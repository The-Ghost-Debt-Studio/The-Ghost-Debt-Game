"""Episode 2 · Scene 1: The Road to Wat Prey Sre (the user, Dec 2026: "split episode 2 for 3
separate scene just like episode 1", "50% indoor and 50% outdoor", "real branding, real stuff",
"no floating things", "nothing should feel like cartoon"; "You can study from episode 1").

The last kilometre to the pagoda on foot, 11:20 PM. The moto-dop sets Sora down among the
last few houses of a roadside hamlet (ep2_road_hamlet.py: a coffin shop, a shut drinks stall,
a grocery house, two stilt houses, one lived in and one left to the forest, the Neak Ta's
banyan), and goes no further. A laterite road runs north from there over a small concrete
bridge and on through the forest, raised on its crown
between two drainage ditches, with wooden power poles down its east side. A tamarind has
come down right across it, roots and all, and taken a pole with it. On the west side stands
Ta Saing's shop, the pagoda's achar, shut since he died: a timber shophouse of his own on
laterite blocks, its front of numbered boards (three lifted out and stood against it), a
railed veranda and a signboard toward the road; inside, a counter with his ledger, abacus
and steelyard, shelves of what a pagoda's people buy (kerosene, incense, beeswax candles,
saffron robes, alms bowls, brass) and household goods whose real labels the game sets on
(ep2Brands.ts); and behind it his family's two-storey house, timber over an open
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

from kit import (ROOT, LIB, box, cloth, collider, cylinder, empty, image_material, import_model, lathe,  # noqa: E402
                 library_material, mesh_object, plain, tube, world_uvs)
import village_nature as VN  # noqa: E402
import ep2_world as W  # noqa: E402
import ep2_road_shops as RS  # noqa: E402
import ep2_road_hamlet as HAM  # noqa: E402
import ep2_old_temple as OT  # noqa: E402
from ep2_road_curve import road_offset, road_point, road_slope, road_x, road_yaw  # noqa: E402

# The glTF importer reuses an existing "glTF Material Output" group and expects all of its
# sockets; kit.gltf_output_group() makes one with only Occlusion, which breaks importing scans
# that carry occlusion maps. Make the full one first (as ep1_area_studio.py does).
from io_scene_gltf2.blender.com.material_helpers import create_settings_group, get_gltf_node_name  # noqa: E402
if get_gltf_node_name() not in bpy.data.node_groups:
    create_settings_group(get_gltf_node_name())

rng = np.random.default_rng(2311)
AREA = bpy.data.collections.new("ep2_area_road")
bpy.context.scene.collection.children.link(AREA)
W.AREA = AREA

# ------------------------------------------------------------------ the plan (runtime X, Z)

FILL = OT.FILL        # the earth pad the buildings stand on
GATE = (-20.0, -36.2)
WALL_Z = -36.2
TREE_Z = -8.0         # the fallen tamarind across the road
CRATER = (-8.7, TREE_Z)  # where its roots came out of the ground
SPIRIT = road_point(11.0, 6.2)
SIGN = (3.4, -2.6)
BRIDGE = (38.6, 41.8)
PATH = [(-19.6, -3.0), (-20.6, -6.8), (-19.2, -11.4), (-18.6, -15.4), (-21.0, -18.8), (-23.0, -22.8),
        (-22.0, -27.6), (-20.6, -31.4), (-20.0, -35.3)]
WALK = (-34.0, -4.8, WALL_Z, 6.4)   # the forest Sora can walk in, west of the road

# The hamlet south of the bridge along the curving road: three expanded ritual/funeral shops
# (Khmer coffin shop, incense & candle shop, offerings shop) + two colonial stilt houses +
# the Neak Ta's banyan.
SPAWN_Z = 97.5
SOUTH_Z = 104.0                        # the walkable road's south end; the far road goes on
FAR_N, FAR_S = -72.0, 134.0            # the road and the forest seen beyond either end
HAMLET_SPECS = HAM.hamlet_specs()
# Local box shapes for ep2_road_houses.py (each is transformed onto its curved station in HAM).
HOME_W = (-15.4, -10.2, 83.6, 89.6)
HOME_E = (9.8, 15.0, 74.6, 80.2)
SHRINE_TREE = road_point(57.5, 16.6)   # the Neak Ta's banyan (clear behind the shrine so roots frame it!)
MINES = road_point(47.5, 8.2)
MILESTONE = road_point(95.0, -4.3)
LAND_SIGN = road_point(63.0, 8.0)
REAL = os.path.join(ROOT, "art-source", "textures", "ep2", "road_real")   # crops of real photos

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


PAD = OT.PAD
# Oriented earth pads (cx, cz, yaw, hx, hz) for the Old Temple and every hamlet building along the curving road.
PAD_OBBS = [
    ((PAD[0] + PAD[1]) / 2, (PAD[2] + PAD[3]) / 2, 0.0, (PAD[1] - PAD[0]) / 2, (PAD[3] - PAD[2]) / 2),
    *[RS.pad_obb(sp) for sp in RS.SHOPS],
    *[spec["obb"] for spec in HAMLET_SPECS.values()],
]


def obb_dist(x, z, obb):
    cx, cz, yaw, hx, hz = obb
    dx, dz = x - cx, z - cz
    c, s = math.cos(-yaw), math.sin(-yaw)
    lx = dx * c - dz * s
    lz = dx * s + dz * c
    return math.hypot(max(abs(lx) - hx, 0.0), max(abs(lz) - hz, 0.0))


def _obb_dist_np(x, z, obb):
    cx, cz, yaw, hx, hz = obb
    dx, dz = x - cx, z - cz
    c, s = math.cos(-yaw), math.sin(-yaw)
    lx = dx * c - dz * s
    lz = dx * s + dz * c
    return np.hypot(np.maximum(np.abs(lx) - hx, 0.0), np.maximum(np.abs(lz) - hz, 0.0))


def pad_dist(x, z):
    return min(obb_dist(x, z, o) for o in PAD_OBBS)


def forest_h(x, z):
    return (0.16 * math.sin(x * 0.13 + 1.1) * math.cos(z * 0.11 - 0.4) + 0.07 * math.sin(x * 0.41 + z * 0.29 + 2.0)
            + 0.04 * math.sin(x * 0.97 - z * 0.83) - 0.05)


GROUND_MASK = os.path.join(ROOT, "public", "assets", "ep2", "ep2_road_ground.png")
MASK_BOUNDS = (-112.0, -156.0, 208.0, 372.0)   # minX, minZ, width, depth: roadFarForest.ts OUTER
MASK_RES = 0.25                                # metres a texel
GROUND_TILE = 2.2                              # every ground mesh is UV'd at the forest floor's tile


def _hash2(ix, iz, seed):
    return np.mod(np.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453, 1.0)


def vnoise(x, z, seed):
    """Smooth value noise in [0, 1] (numpy arrays or floats)."""
    ix, iz = np.floor(x), np.floor(z)
    fx, fz = x - ix, z - iz
    ux, uz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b = _hash2(ix, iz, seed), _hash2(ix + 1, iz, seed)
    c, d = _hash2(ix, iz + 1, seed), _hash2(ix + 1, iz + 1, seed)
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz


def fbm2(x, z, seed, scale):
    """Three octaves of value noise, features about `scale` metres across."""
    x, z = x / scale, z / scale
    return (vnoise(x, z, seed) * 0.55 + vnoise(x * 2.07 + 17.3, z * 2.07 - 9.1, seed + 1) * 0.3
            + vnoise(x * 4.3 - 5.7, z * 4.3 + 31.9, seed + 2) * 0.15)


def sstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def pad_reach(x, z):
    """How far a yard's trodden earth frays past its outline here (0..1.1 m)."""
    return 1.1 * fbm2(x, z, 11, 2.8)


PAD_GROW = 1.0
PAD_ROUND = 1.3


def pad_field(x, z):
    """Distance (m) outside the rotated yards' outlines: ragged rounded edges away from the
    road, keeping the ditches open along the curving road frontage."""
    raw = np.min([_obb_dist_np(x, z, o) for o in PAD_OBBS], axis=0)
    wx = x + (fbm2(x, z, 31, 5.0) - 0.5) * 2.0
    wz = z + (fbm2(x, z, 37, 5.0) - 0.5) * 2.0
    k = PAD_ROUND
    inset = [(cx, cz, yaw, max(0.2, hx - k), max(0.2, hz - k)) for cx, cz, yaw, hx, hz in PAD_OBBS]
    warped = np.min([_obb_dist_np(wx, wz, o) for o in inset], axis=0) - (k + PAD_GROW)
    d_road = np.abs(road_offset(x, z))
    return raw + (warped - raw) * sstep(5.0, 7.0, d_road)


def ditch_calm(x, z):
    """0 where a shop's footbridge spans the curving ditch, 1 away from them."""
    calm = 1.0
    lat = road_offset(x, z)
    bridges = [(sp["z"] + 0.35 * sp["side"], sp["side"]) for sp in RS.SHOPS]
    for zb, side in bridges:
        near = (1 - sstep(1.2, 3.2, np.abs(z - zb))) * (np.asarray(lat) * side > 0)
        calm = calm * (1 - near)
    return calm


def ditch_shift(x, z):
    """Natural wandering of each shoulder/ditch along the curved road."""
    lat = road_offset(x, z)
    side = np.where(lat < 0, -50.0, 50.0)
    ends = sstep(FAR_N, FAR_N + 10.0, z) * (1 - sstep(FAR_S - 10.0, FAR_S, z))
    return ((fbm2(side, z, 41, 16.0) - 0.5) * 1.15 + (fbm2(side, z, 42, 6.0) - 0.5) * 0.48) * ends * ditch_calm(x, z)


STREAM_Z = (BRIDGE[0] + BRIDGE[1]) / 2


def gully_z(x):
    return STREAM_Z + (fbm2(x, 0.0, 51, 14.0) - 0.5) * 4.4 * sstep(4.5, 11.0, np.abs(x))


def gully_width(x):
    return 1.0 + (fbm2(x, 0.0, 53, 9.0) - 0.5) * 0.7 * sstep(4.5, 11.0, np.abs(x))


def H(x, z):
    """The ground's height at runtime (x, z) along the curving road."""
    lat = float(road_offset(x, z))
    d = abs(lat)
    dd = d - float(ditch_shift(x, z)) * smooth(2.0, 3.2, d)
    road = float(np.interp(dd, _PL, _PZ))
    trough = math.exp(-((dd - 4.05) / 0.45) ** 2)
    road -= 0.07 * trough * (2.0 * float(fbm2(-50.0 if lat < 0 else 50.0, z, 47, 8.0)) - 1.0) * float(ditch_calm(x, z))
    h = road + (forest_h(x, z) - road) * smooth(6.6, 9.5, dd)
    # Realistic twin wheel ruts + scuffed stony crown following the curving road.
    ends = smooth(FAR_N, FAR_N + 10.0, z) * (1 - smooth(FAR_S - 10.0, FAR_S, z))
    rut = math.exp(-((d - 0.98) / 0.27) ** 2) + 0.65 * math.exp(-((d - 1.88) / 0.30) ** 2)
    crown_grass = 0.015 * math.exp(-(d / 0.42) ** 2) * (0.4 + 0.6 * float(fbm2(x, z, 29, 2.4)))
    h += ends * crown_grass
    h -= ends * (0.032 * rut * (0.55 + 0.9 * float(fbm2(x, z, 21, 2.8))) + 0.016 * float(fbm2(x, z, 23, 0.85)) * (1 - smooth(2.4, 3.1, d)))
    # Stream gully under the bridge (road_x(STREAM_Z) == 0).
    gully = math.exp(-((z - float(gully_z(x))) / (1.25 * float(gully_width(x)))) ** 2)
    h -= 1.25 * gully * smooth(3.0, 4.2, d)
    # Oriented building pads eased into the forest floor.
    p = 1 - smooth(0.0, 1.6, max(0.0, float(pad_field(x, z)) - 0.6 * float(pad_reach(x, z))))
    h += (FILL - h) * p
    h -= 0.035 * (1 - smooth(0.4, 1.1, path_dist(x, z)))
    h -= 0.22 * math.exp(-(((x - CRATER[0]) / 1.0) ** 2 + ((z - CRATER[1]) / 1.35) ** 2))
    h += (0.06 - h) * smooth(WALL_Z + 0.6, WALL_Z - 1.4, z) * (1 - smooth(3.0, 5.0, d)) if z < WALL_Z else 0
    return h


def ground(x, y):
    return H(x, y)


def _seg_dist_np(x, z, a, b):
    (ax, az), (bx, bz) = a, b
    dx, dz = bx - ax, bz - az
    t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0.0, 1.0)
    return np.hypot(x - ax - t * dx, z - az - t * dz)


def ground_weights(x, z):
    """Surface weights (road laterite, ditch mud, trodden yard, rest forest floor) along the curved road."""
    lat = road_offset(x, z)
    d = np.abs(lat)
    pad = pad_field(x, z)
    path = np.min([_seg_dist_np(x, z, PATH[i], PATH[i + 1]) for i in range(len(PATH) - 1)], axis=0)
    side = np.where(lat < 0, -50.0, 50.0)
    shift = ditch_shift(x, z)
    edge = 2.9 + (fbm2(x, z, 1, 2.4) - 0.5) * 0.95 + shift
    road = 1 - sstep(edge - 0.45, edge + 0.42, d)
    road *= 1 - 0.78 * sstep(0.54, 0.78, fbm2(x, z, 4, 1.7)) * sstep(1.4, 2.7, d)
    # Sparse tufts/leaves creeping into the middle crown strip between wheel ruts!
    road *= 1 - 0.42 * sstep(0.58, 0.78, fbm2(x, z, 9, 2.1)) * (1 - sstep(0.0, 0.65, d))
    outer = 5.2 + shift + (fbm2(x, z, 2, 1.6) - 0.5) * 1.15 + (fbm2(side, z, 43, 12.0) - 0.5) * 0.9
    ditch = sstep(edge - 0.2, edge + 0.55, d) * (1 - sstep(outer - 0.55, outer + 0.55, d))
    ditch *= 0.45 + 0.55 * np.exp(-((d - 4.05 - shift) / (0.5 + 0.3 * fbm2(side, z, 48, 5.0))) ** 2)
    ditch *= 1 - 0.58 * sstep(0.6, 0.8, fbm2(x, z, 6, 1.1))
    ditch *= 1 - 0.58 * sstep(0.5, 0.68, fbm2(side, z, 45, 7.0)) * sstep(edge + 0.5, edge + 1.3, d)
    gz = np.abs(z - gully_z(x)) / gully_width(x)
    gully = (1 - sstep(1.5, 2.9, gz + (fbm2(x, z, 3, 1.5) - 0.5) * 1.0)) * sstep(3.0, 3.7, d)
    ditch = np.maximum(ditch, gully)
    crater = np.hypot((x - CRATER[0]) / 1.15, (z - CRATER[1]) / 1.5) + (fbm2(x, z, 8, 0.8) - 0.5) * 0.5
    ditch = np.maximum(ditch, 1 - sstep(0.7, 1.1, crater))
    yard = 1 - sstep(-0.5, 1.0, pad - pad_reach(x, z))
    yard *= 1 - 0.55 * sstep(0.6, 0.82, fbm2(x, z, 5, 1.3))
    yard = np.maximum(yard, (1 - sstep(0.3, 1.05, path + (fbm2(x, z, 7, 1.2) - 0.5) * 0.6)) * 0.85)
    road = np.clip(road, 0, 1)
    ditch = np.clip(ditch, 0, 1) * (1 - road)
    yard = np.clip(yard, 0, 1) * (1 - road - ditch)
    return road, ditch, yard


def bake_ground_mask():
    """The game's ground mask (R road, G ditch, B yard) over everything the road's world
    reaches, at MASK_RES; its first row is the north edge (minZ)."""
    x0, z0, w, d = MASK_BOUNDS
    nx, nz = int(round(w / MASK_RES)), int(round(d / MASK_RES))
    xs = x0 + (np.arange(nx) + 0.5) * MASK_RES
    zs = z0 + (np.arange(nz) + 0.5) * MASK_RES
    X, Z = np.meshgrid(xs, zs[::-1])            # Blender stores the bottom row first
    r, g, b = ground_weights(X, Z)
    px = np.stack([r, g, b, np.ones_like(r)], axis=-1).astype(np.float32)
    img = bpy.data.images.new("ep2_road_ground_mask", nx, nz, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = GROUND_MASK
    img.file_format = "PNG"
    os.makedirs(os.path.dirname(GROUND_MASK), exist_ok=True)
    img.save()
    bpy.data.images.remove(img)
    print(f"[ep2_area_road] ground mask {nx}x{nz} -> {GROUND_MASK}", flush=True)


KINDS = ("floor", "road", "ditch", "yard")


def kinds_at(x, z):
    """The surface most present at each point (for the authored meshes' materials)."""
    r, g, b = ground_weights(np.asarray(x, dtype=float), np.asarray(z, dtype=float))
    return np.argmax(np.stack([1 - r - g - b, r, g, b]), axis=0)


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
        ("steel", (0.32, 0.33, 0.34), 0.35, 0.95),
        ("sign_blue", (0.06, 0.14, 0.3), 0.55, 0.3), ("gilt", (0.5, 0.36, 0.12), 0.35, 0.85),
        ("lacquer", (0.22, 0.03, 0.02), 0.35, 0.0), ("ash", (0.28, 0.27, 0.25), 1.0, 0.0),
        ("wax", (0.82, 0.78, 0.66), 0.6, 0.0), ("ember", (0.9, 0.3, 0.05), 0.8, 0.0),
    ]:
        m[key] = plain("M_ep2_road_" + key, col, rough=rough, metal=metal)
    m["ember"] = plain("M_ep2_road_ember", (0.9, 0.3, 0.05), rough=0.8, emission=(1.0, 0.35, 0.06), strength=2.0)
    m["flame"] = plain("M_ep2_road_flame", (1.0, 0.62, 0.25), rough=0.5, emission=(1.0, 0.6, 0.22), strength=6.0)
    m["water"].surface_render_method = "BLENDED"
    m["glass"] = plain("M_ep2_road_glass", (0.5, 0.55, 0.53), rough=0.05, alpha=0.22)
    m["glass"].surface_render_method = "BLENDED"
    # Ta Saing's stock: saffron robes, lacquered alms bowls, incense, beeswax, sweets.
    # (The linen scan's own colour is a blue-grey: the weave is kept, the colour given outright.)
    m["saffron"] = library_material("rough_linen", "M_ep2_road_saffron", colour=(0.72, 0.3, 0.035), tile=0.6)
    m["white_cloth"] = library_material("rough_linen", "M_ep2_road_white_cloth", colour=(0.78, 0.75, 0.68), tile=0.6)
    for key, col, rough in [("lacquer_black", (0.02, 0.018, 0.016), 0.28), ("incense", (0.36, 0.22, 0.13), 0.95),
                            ("beeswax", (0.72, 0.55, 0.22), 0.5), ("candy_dark", (0.28, 0.12, 0.05), 0.5),
                            ("candy_light", (0.8, 0.72, 0.5), 0.55)]:
        m[key] = plain("M_ep2_road_" + key, col, rough=rough)
    # The Old Temple calendar face: the game paints the month on it (ep2Brands.ts).
    m["calendar_face"] = plain("M_ep2_road_shop_calendar_face", (0.85, 0.82, 0.74), rough=0.9)
    # The sign's painted face: the game paints the Khmer and the arrow on it (TempleRoad.ts).
    m["sign_face"] = plain("M_ep2_road_sign_face", (0.06, 0.14, 0.3), rough=0.6)
    photo = os.path.join(ROOT, "art-source", "textures", "ep1", "T_ep1_family_prints_BC.png")
    m["photo"] = image_material("M_ep2_road_photo", photo, rough=0.7)
    # Episode 1's own surfaces (the user, Dec 2026: "the whole environment, color, must be
    # match in episode 1 Village Scene"). The village road's shop timber, rusted tin, brick,
    # plaster and concrete (village_road.materials(): the same library sets at the same tints)
    # replace this scene's brighter ones, so every building on the road, the hamlet's, Ta
    # Saing's and the family's, is cut from the same stuff as Episode 1's; its small brass,
    # steel, porcelain, paper and lacquer are the shop goods' own darker, truer values.
    import shop_goods as G
    import village_road as VR

    sm = VR.materials()
    W.SM = sm
    for key, ep1 in (("boards", "planks"), ("teak", "dark_wood"), ("rust", "tin"), ("planks", "deck"),
                     ("floorboards", "deck"), ("brick", "brick"), ("concrete", "concrete"), ("iron", "iron"),
                     ("plaster", "plaster"), ("thatch", "thatch")):
        m[key] = sm[ep1]
    m["shutter"] = sm["shutter"]
    g = G.materials(sm)
    for key, ep1 in (("brass", "brass"), ("steel", "steel"), ("porcelain", "porcelain"), ("paper", "paper"),
                     ("wax", "wax"), ("thread_red", "thread_red"), ("gilt", "shrine_gold"), ("lacquer", "shrine_lacquer"),
                     ("lacquer_black", "black_paint"), ("incense", "incense"), ("beeswax", "wax")):
        m[key] = g[ep1]
    m["goods"] = g
    return m


m = materials()
W.M = m


def terrain():
    """One ground, by material: road, ditches, yard, path and forest floor."""
    # Half-metre cells where she walks and looks closely, metre cells out in the far forest and
    # along the road seen beyond either end (one grid, so the two sizes meet without seams).
    xs = np.concatenate([np.arange(-52.0, -28.0, 1.0), np.arange(-28.0, 26.0, 0.5), np.arange(26.0, 42.01, 1.0)])
    zs = np.concatenate([np.arange(FAR_N, -44.0, 1.0), np.arange(-44.0, 108.0, 0.5), np.arange(108.0, FAR_S + 0.01, 1.0)])
    nx, nz = len(xs), len(zs)
    verts = [(float(x), float(z), H(float(x), float(z))) for z in zs for x in xs]
    CX, CZ = np.meshgrid((xs[:-1] + xs[1:]) / 2, (zs[:-1] + zs[1:]) / 2)
    kind_of = kinds_at(CX, CZ)
    by_kind = {}
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i
            by_kind.setdefault(KINDS[kind_of[j, i]], []).append((a, a + 1, a + nx + 1, a + nx))
    for kind, faces in by_kind.items():
        used = sorted({v for f in faces for v in f})
        remap = {v: k for k, v in enumerate(used)}
        me = bpy.data.meshes.new("ground_" + kind)
        me.from_pydata([verts[v] for v in used], [], [tuple(remap[v] for v in f) for f in faces])
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(m[kind])
        o = bpy.data.objects.new("ground_" + kind, me)
        AREA.objects.link(o)
        # One UV scale on every surface (the game mixes them in one material by the mask).
        uv = me.uv_layers.new(name="UVMap")
        for li, loop in enumerate(me.loops):
            c = me.vertices[loop.vertex_index].co
            uv.data[li].uv = (c.x / GROUND_TILE, c.y / GROUND_TILE)
    bake_ground_mask()
    # What Sora walks on: a generous mesh covering the entire curved hamlet, Stupa Garden, cruciform temple & forest!
    cx = np.arange(-44.0, 34.01, 1.0)
    cz = np.arange(-44.0, SOUTH_Z + 2.01, 1.0)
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
    W.quad("stream_water", (-52, BRIDGE[0] - 2.4, -0.55), (42, BRIDGE[1] + 2.4, -0.55), m["water"])


terrain()

# ------------------------------------------------------------------ boundaries (following the curved road)


def wall_line(name, x0, z0, x1, z1, h=4.0):
    x0, x1 = min(x0, x1), max(x0, x1)
    z0, z1 = min(z0, z1), max(z0, z1)
    collider("boundary_" + name, AREA, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, -1.0, h, "dirt")


def curved_wall(name, z0, z1, lateral, step=5.0, h=4.0):
    """A chain of oriented wall colliders offset by `lateral` metres from the curving centerline."""
    zs = np.linspace(z0, z1, max(2, int(round(abs(z1 - z0) / step)) + 1))
    pts = [road_point(float(z), lateral) for z in zs]
    for k in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[k], pts[k + 1]
        length = math.hypot(bx - ax, bz - az)
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        ang = math.atan2(bz - az, bx - ax)
        o = collider(f"boundary_{name}_{k}", AREA, -length / 2 - 0.15, length / 2 + 0.15, -0.18, 0.18, -1.0, h, "dirt")
        o.matrix_world = Matrix.Translation((mx, mz, 0.0)) @ Matrix.Rotation(ang, 4, "Z")


HAMLET_Z0 = 43.6
# South of the bridge the hamlet opens out ±23.5 m either side of the curving centerline for the expanded shops & houses.
sx0, _ = road_point(SOUTH_Z, -23.8)
sx1, _ = road_point(SOUTH_Z, 23.8)
wall_line("south", sx0, SOUTH_Z, sx1, SOUTH_Z)
curved_wall("hamlet_west", HAMLET_Z0, SOUTH_Z, -23.5, step=6.0)
curved_wall("hamlet_east", HAMLET_Z0, SOUTH_Z, 23.5, step=6.0)
wall_line("bank_west", -23.5, HAMLET_Z0, -4.1, HAMLET_Z0)
wall_line("bank_east", 4.1, HAMLET_Z0, 23.5, HAMLET_Z0)
# Forest corridor & wide-open Stupa Garden / Cruciform Old Temple / Spirit Checkpoint (ZERO blocking invisible walls!)
curved_wall("west_lane", 10.5, HAMLET_Z0, -7.4, step=4.0)
curved_wall("east_south", 16.5, HAMLET_Z0, 7.6, step=4.0)
curved_wall("east_spirit", 6.8, 16.5, 11.4, step=3.5)
# East Stupa Garden perimeter: traces BEHIND the stupas at x = +21.5 so the road-facing Stupa Garden is 100% OPEN!
wall_line("stupa_south", 11.2, 6.8, 21.5, 6.8)
wall_line("stupa_east", 21.5, -17.2, 21.5, 6.8)
wall_line("stupa_north", 5.5, -17.2, 21.5, -17.2)
curved_wall("east_north", -44.0, -17.2, 5.8, step=5.0)
wall_line("west_south", -36, 10.5, -7.4, 10.5)
wall_line("west", -36, WALL_Z, -36, 10.5)
curved_wall("road_north", -44.0, -19.5, -5.2, step=5.0)
nx0, _ = road_point(-44.0, -5.8)
nx1, _ = road_point(-44.0, 6.2)
wall_line("north", nx0, -44, nx1, -44)
# Exact-fit collider matching ONLY the visible collapsed ancient laterite gateway & rusted oil-drum barricade!
collider("fallen_tamarind", AREA, -4.45, 4.45, TREE_Z - 1.35, TREE_Z + 1.95, -0.4, 2.5, "stone")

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


def _trim_banyan_vines(banyan_lods):
    """Shortens overly long hanging `Vines_01` curtains & thin outer aerial roots (`BanyanTreeBark`
    at r > 2.4 m, z < 3.8 m) across every `forest_banyan` LOD so the canopy stays haunted and
    overgrown overhead without dropping cluttered vertical pole curtains onto the road & shrines!"""
    removed_faces = 0
    for obj in banyan_lods:
        if obj is None or obj.type != "MESH" or not obj.data:
            continue
        me = obj.data
        vine_idx = {i for i, mt in enumerate(me.materials) if mt and "vine" in mt.name.lower()}
        bark_idx = {i for i, mt in enumerate(me.materials) if mt and "bark" in mt.name.lower()}
        bm = bmesh.new()
        bm.from_mesh(me)
        kill = []
        for f in bm.faces:
            mi = f.material_index
            if mi in vine_idx:
                if min(v.co.z for v in f.verts) < 4.2:
                    kill.append(f)
            elif mi in bark_idx:
                if min(v.co.z for v in f.verts) < 3.8:
                    c = f.calc_center_median()
                    if math.hypot(c.x, c.y) > 2.4:
                        kill.append(f)
        if kill:
            bmesh.ops.delete(bm, geom=kill, context="FACES")
            removed_faces += len(kill)
            bm.to_mesh(me)
            me.update()
        bm.free()
    print(f"[ep2_area_road] trimmed {removed_faces} overly long banyan vine/aerial-root faces", flush=True)


_trim_banyan_vines(FLORA["forest_banyan"])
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
    lat = abs(float(road_offset(x, z)))
    in_forest = x0 - pad < x < x1 + pad and z0 - pad < z < z1 + pad
    on_road = lat < 5.5 + pad and -9.6 - pad < z < HAMLET_Z0 + pad
    in_hamlet = lat < 21.5 + pad and HAMLET_Z0 - pad < z < SOUTH_Z + pad
    return in_forest or on_road or in_hamlet


def walk_dist(x, z):
    x0, x1, z0, z1 = WALK
    lat = abs(float(road_offset(x, z)))
    d_forest = rect_dist(x, z, (x0, x1, z0, z1))
    d_road = math.hypot(max(lat - 5.5, 0.0), max(-9.6 - z, 0.0, z - HAMLET_Z0))
    d_hamlet = math.hypot(max(lat - 21.5, 0.0), max(HAMLET_Z0 - z, 0.0, z - SOUTH_Z))
    return min(d_forest, d_road, d_hamlet)


def in_stupa_garden(x, z, pad=0.0):
    """True inside either the East Roadside Stupa Garden or the NW Temple Stupa Garden
    (kept 100% clear of banana trees, bamboo, forest trees, shrubs, and tall jungle ferns!)."""
    east = (4.5 - pad < x < 21.8 + pad) and (-17.2 - pad < z < 7.2 + pad)
    nw = (-16.2 - pad < x < -4.5 + pad) and (-19.2 - pad < z < -8.8 + pad)
    return east or nw


def keep_clear(x, z, r):
    lat = abs(float(road_offset(x, z)))
    if lat < 5.8 + r:
        return False                        # the curving road, its ditches and verges, end to end
    if HAMLET_Z0 - 1.0 < z < SOUTH_Z + 1.0 and lat < 19.2 + r:
        return False                        # the hamlet's expanded shop yards (its bananas are set by hand)
    if pad_dist(x, z) < 3.8 + r:
        return False
    if path_dist(x, z) < 2.1 + r:
        return False
    if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 5.2 + r:
        return False
    if in_stupa_garden(x, z, r + 0.6):
        return False
    if abs(z - WALL_Z) < 1.8 + r and x < -4:
        return False
    if abs(z - float(gully_z(x))) < (3.0 if lat < 9 else 1.7) + r:
        return False                        # the stream, in its gully
    if abs(z - TREE_Z) < 3.2 and -9.5 < x < 12.5:
        return False                        # the collapsed ancient gateway roadblock stands here
    return True


BANYANS = [
    # 12 giant strangler figs framing the bends, looming behind the expanded shops and old temple.
    (-26.5, WALL_Z + 4.6, 0.6, 1.05, 0, 1.4),            # beside the pagoda's back gate
    (SHRINE_TREE[0], SHRINE_TREE[1], 2.3, 1.12, 0, 1.4),  # the Neak Ta's banyan across the hamlet
    (*road_point(76.5, -32.0), 4.1, 1.18, 1, 1.4),       # looming far behind Sok Heng's expanded Khmer coffin shop
    (*road_point(60.5, -31.5), 1.4, 1.05, 1, 0.0),       # far behind Chheang Ly's expanded incense & candle shop (zero aerial root intrusion!)
    (*road_point(84.5, 32.0), 5.3, 1.12, 1, 0.0),        # far behind Meng Hour's expanded offering shop
    (*road_point(27.5, -13.5), 1.2, 1.08, 0, 0.0),       # overhanging the dark forest bend (west)
    (*road_point(20.5, 17.2), 5.0, 1.08, 0, 0.0),        # set back well clear of the Phra Phum spirit checkpoint!
    (*road_point(34.0, 13.8), 2.8, 1.0, 1, 0.0),         # overlooking the bridge stream (east)
    (*road_point(-24.0, 13.5), 3.3, 1.15, 1, 0.0),       # framing the north bend past the fallen tree
    (*road_point(-22.0, -11.8), 0.9, 1.05, 1, 0.0),      # west side past the fallen tree
    (*road_point(114.0, -13.0), 0.4, 1.1, 2, 0.0),       # down the curved road behind spawn (west)
    (*road_point(108.0, 14.0), 3.7, 1.08, 2, 0.0),       # down the curved road behind spawn (east)
]


def forest():
    placed = []

    def free(x, z, r):
        return all(math.hypot(x - px, z - pz) > r + pr for px, pz, pr in placed)

    for x, z, yaw, s, lod, trunk in BANYANS:
        plant("forest_banyan", x, z, yaw, s, lod=lod, trunk=trunk)
        placed.append((x, z, 3.8 * s))
    # Overhanging leaning broadleaf trees right along the curving forest corridor (bridge -> Ta Saing
    # and past the fallen tree) so the canopy closes overhead into a dark tropical tunnel!
    for z in np.arange(-38.0, 36.0, 4.6):
        if -10.5 < z < 4.5:
            continue
        for side in (-1, 1):
            px, pz = road_point(float(z) + rng.uniform(-1.2, 1.2), side * (6.3 + rng.uniform(0.0, 1.4)))
            if not keep_clear(px, pz, 0.2) or not free(px, pz, 1.6):
                continue
            # Lean 8..13 degrees inward toward the curving road!
            inward = -side * math.radians(rng.uniform(8.0, 13.5))
            plant("forest_tree_gn", px, pz, rng.uniform(0, math.tau), rng.uniform(0.92, 1.22),
                  lod=0 if z > -14.0 else 1, tilt=(0.0, inward), trunk=0.35)
            placed.append((px, pz, 1.6))
    # ZERO palm trees across Act 1 of Episode 2!
    # Lush banana groves tucked between the hamlet shops, behind yards, and along the forest verge
    # (STRICTLY ZERO bananas inside the Stupa Garden!).
    banana_spots = [
        (-17.4, 2.6), (-17.6, -1.4), (-24.6, -13.8),
        road_point(18.0, 10.5), road_point(25.0, -8.8),
        road_point(33.5, 8.6), road_point(32.5, -8.6), road_point(8.5, -12.4),
        # Between every hamlet shop & stilt house (strictly clear of expanded rear rooms & annexes)
        road_point(48.0, -12.5), road_point(69.5, -18.5), road_point(84.2, -19.5), road_point(98.5, -18.0),
        road_point(56.5, -19.8), road_point(76.5, -20.5), road_point(46.2, -11.5),
        road_point(94.5, 13.0), road_point(76.0, 17.8), road_point(62.8, 14.5), road_point(98.2, 12.8),
        road_point(85.0, 20.0), road_point(52.5, 12.0), road_point(45.5, 11.8),
        road_point(104.5, -9.4), road_point(105.5, 9.8), road_point(-26.0, 9.0),
    ]
    for x, z in banana_spots:
        if free(x, z, 1.2) and pad_dist(x, z) > 4.6 and not in_stupa_garden(x, z, 2.5):
            plant("banana_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.85, 1.15),
                  lod=0 if pad_dist(x, z) < 5.5 else 1, trunk=0.0)
            placed.append((x, z, 1.2))
    # Dense bamboo thickets by the stream gully, dark bends, and behind the hamlet houses (ZERO inside Stupa Garden!).
    bamboo_spots = [
        road_point(35.0, -11.5), road_point(35.8, 10.8), road_point(44.2, -11.8), road_point(44.6, 11.5),
        (-22.0, 2.4), (-31.0, -8.0), road_point(-30.0, 12.5), (-29.5, -26.5),
        road_point(22.0, -11.5), road_point(20.5, 11.8), road_point(11.5, -12.0), road_point(29.0, 12.2),
        road_point(50.5, -19.5), road_point(65.0, -21.0), road_point(82.0, -21.5), road_point(98.5, -20.5),
        road_point(60.0, 19.5), road_point(74.0, 20.5), road_point(88.0, 20.5), road_point(101.0, 19.0),
        road_point(-21.0, -12.5), road_point(112.0, -11.0), road_point(112.0, 11.0),
    ]
    for x, z in bamboo_spots:
        if free(x, z, 1.9) and pad_dist(x, z) > 5.6 and not in_stupa_garden(x, z, 3.0):
            plant("bamboo_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.92, 1.25),
                  lod=0 if walk_dist(x, z) < 7 else (1 if walk_dist(x, z) < 15 else 2), trunk=0.0)
            placed.append((x, z, 1.9))
    # Thick, tight multi-story broadleaf jungle canopy (2.6 m grid, dense impenetrable edge wall!)
    n = 0
    for z in np.arange(FAR_N + 2.0, FAR_S - 1.0, 2.65):
        for x in np.arange(-50.0, 40.5, 2.65):
            px, pz = x + rng.uniform(-1.1, 1.1), z + rng.uniform(-1.1, 1.1)
            if not keep_clear(px, pz, 0.35) or not free(px, pz, 1.45):
                continue
            wd = walk_dist(px, pz)
            lat = abs(float(road_offset(px, pz)))
            beyond = (pz > SOUTH_Z or pz < -44.0) and lat < 28.0
            # Very dense right along the forest edge; thinner only far back in deep shadow.
            skip_p = 0.02 if wd < 11 else (0.10 if wd < 20 else 0.22)
            if (wd > 29 and not beyond) or rng.random() < skip_p:
                continue
            key = "dead" if rng.random() < 0.04 else "forest_tree_gn"
            road_near = lat - 4.0 if -10 < pz < SOUTH_Z else 99
            near = min(path_dist(px, pz), road_near, pad_dist(px, pz))
            lod = 0 if near < 3.6 else (1 if min(near, wd + 4.0) < 11.0 else 2)
            plant(key, px, pz, rng.uniform(0, math.tau), rng.uniform(0.75, 1.24), lod=lod)
            placed.append((px, pz, 1.45))
            n += 1
    return n


trees = forest()


def _build_grass_template(name, src_list, target_h, loc, seed, target_tris=950):
    """Builds one wide, lush multi-layered 2K scanned grass turf cluster, foot at local z=0,
    decimated to a crisp ~950-tri budget for 60 FPS thin-instancing (`RoadGrass`)."""
    pieces = sorted(src_list, key=lambda o: -max(o.dimensions))[:5]
    if not pieces:
        return None
    bm = bmesh.new()
    trng = np.random.default_rng(seed)
    n_clumps = min(5, max(4, len(pieces)))
    for k in range(n_clumps):
        src = pieces[k % len(pieces)]
        tmp = bmesh.new()
        tmp.from_mesh(src.data)
        co = [v.co for v in tmp.verts]
        if not co:
            tmp.free()
            continue
        low = Vector((sum(c.x for c in co) / len(co), sum(c.y for c in co) / len(co), min(c.z for c in co)))
        h = max(c.z for c in co) - low.z
        a = k * math.tau / max(1, n_clumps - 1) + float(trng.uniform(-0.35, 0.35))
        # Spread 4 outer tufts around a denser center tuft -> lush 0.58m wide natural turf mat!
        off = Vector((math.cos(a), math.sin(a), 0.0)) * (float(trng.uniform(0.14, 0.21)) if k else 0.0)
        sc = (target_h * float(trng.uniform(0.84, 1.08))) / max(h, 0.05)
        bmesh.ops.transform(
            tmp,
            verts=tmp.verts,
            matrix=Matrix.Translation(off) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Scale(sc, 4) @ Matrix.Translation(-low),
        )
        me2 = bpy.data.meshes.new(f"tmp_{name}_{k}")
        tmp.to_mesh(me2)
        tmp.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for mt in pieces[0].data.materials:
        me.materials.append(mt)
    obj = bpy.data.objects.new(name, me)
    AREA.objects.link(obj)
    # Trim excess micro-triangles while preserving the full 2K alpha-cutout blade silhouette for 60 FPS!
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > target_tris * 1.15:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("grass_lod", "DECIMATE")
        mod.ratio = max(0.24, target_tris / max(1, tris))
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.location = loc
    return obj


def understory():
    """Thick 2K tropical ferns, aroids, shrubs, lush multi-species roadside & yard grass & wild herbs
    (ZERO fallen wood branches, dead trunks, bark debris, or stumps anywhere in Episode 2!)."""
    under = {
        "fern": VN.poly_haven("fern_02"),
        "shrub": VN.poly_haven("shrub_03") + VN.poly_haven("shrub_04") + VN.poly_haven("shrub_sorrel_01"),
        "anthurium": VN.poly_haven("anthurium_botany_01"),
        "calathea": VN.poly_haven("calathea_orbifolia_01"),
        "nettle": VN.poly_haven("nettle_plant"),
        "weed": VN.poly_haven("weed_plant_02"),
    }
    grass_m1 = VN.poly_haven("grass_medium_01")
    grass_m2 = VN.poly_haven("grass_medium_02")
    grass_berm = VN.poly_haven("grass_bermuda_01")
    wild_herbs = VN.poly_haven("dandelion_01") + VN.poly_haven("celandine_01")
    VN.unify_palette()
    # Keep natural lush tropical grass tones vibrant (prevent unify_palette from crushing grass to dark mud!)
    for mt in bpy.data.materials:
        if any(k in mt.name.lower() for k in ("grass_medium", "grass_bermuda")):
            if mt.use_nodes:
                for node in mt.node_tree.nodes:
                    if node.type == "HUE_SAT":
                        node.inputs["Saturation"].default_value = 1.08
                        node.inputs["Value"].default_value = 0.88
    swapped_2k = VN.use_2k_maps()
    print(f"[ep2_area_road] upgraded {swapped_2k} Poly Haven plant/grass/bark maps to 2K", flush=True)

    # Export TWO lush, natural-height 2K photogrammetry turf cluster templates for runtime `RoadGrass`!
    _build_grass_template("tpl_ep2_grass_tall", grass_m1, 0.30, (-60.0, -60.0, -60.0), 624810, target_tris=950)
    _build_grass_template("tpl_ep2_grass_low", grass_m2, 0.18, (-64.0, -60.0, -60.0), 624811, target_tris=900)

    counts = {"under": 0}
    for _ in range(56000):
        if counts["under"] >= 1650:
            break
        x, z = rng.uniform(-46, 36), rng.uniform(-52, 122)
        wd = walk_dist(x, z)
        lat = abs(float(road_offset(x, z)))
        if wd > 12 or path_dist(x, z) < 1.35 or pad_dist(x, z) < 2.6 or lat < 4.65 or in_stupa_garden(x, z, 0.8):
            continue
        if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.35 or (abs(z - WALL_Z) < 0.8 and x < -4):
            continue
        kind = str(rng.choice(["fern", "fern", "fern", "shrub", "anthurium", "calathea", "nettle", "weed", "fern"]))
        src = under[kind][int(rng.integers(len(under[kind])))]
        o = VN.put(AREA, src, x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.62, 1.04))
        o.name = f"undergrowth_{kind}_{counts['under']}"
        counts["under"] += 1

    # Lush multi-species 2K roadside & yard-edge grass carpeting BOTH curving road edges, ditches & banks!
    low_grass = grass_m2 + grass_berm
    tall_grass = grass_m1 + grass_m2
    shrine_xy = road_point(57.5, 9.5)
    n = 0
    for _ in range(95000):
        if n >= 4200:
            break
        z = float(rng.uniform(-36.0, 128.0))
        lat_raw = float(rng.uniform(-9.5, 9.5))
        x, z = road_point(z, lat_raw)
        d = abs(lat_raw)
        dd = d - float(ditch_shift(x, z))
        if not (2.75 < dd < 8.6) or abs(z - STREAM_Z) < 2.6:
            continue
        if pad_dist(x, z) < 0.65 or math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.15:
            continue
        if math.hypot(x - shrine_xy[0], z - shrine_xy[1]) < 0.85:
            continue
        if seg_dist(x, z, (-3.6, OT.ZC), (-2.4, OT.ZC)) < 1.8:
            continue
        # Natural ankle-height creeping grass right against the red laterite shoulder; lush knee-below tufts farther out!
        if dd < 4.0:
            pool = low_grass
            sc = float(rng.uniform(0.38, 0.58))
        else:
            pool = tall_grass
            sc = float(rng.uniform(0.46, 0.70))
        VN.put(AREA, pool[int(rng.integers(len(pool)))], x, z, ground, rng.uniform(0, math.tau), sc, sink=0.020)
        n += 1
    # Additional lush grass patches carpeting open hamlet yards, around house stilts, shrine clearing & between shops!
    yard_n = 0
    for _ in range(36000):
        if yard_n >= 1100:
            break
        z_st = float(rng.uniform(44.0, 104.0))
        lat_raw = float(rng.uniform(-16.5, 16.5))
        if abs(lat_raw) < 4.4:
            continue
        x, z = road_point(z_st, lat_raw)
        if pad_dist(x, z) < 0.45 or math.hypot(x - shrine_xy[0], z - shrine_xy[1]) < 0.82:
            continue
        pool = low_grass if rng.random() < 0.65 else tall_grass
        sc = float(rng.uniform(0.38, 0.62))
        VN.put(AREA, pool[int(rng.integers(len(pool)))], x, z, ground, rng.uniform(0, math.tau), sc, sink=0.020)
        yard_n += 1
    counts["grass"] = n + yard_n

    # Wild tropical roadside herbs (`dandelion_01`, `celandine_01`) woven naturally into the grass banks!
    herbs = 0
    if wild_herbs:
        for _ in range(12000):
            if herbs >= 320:
                break
            z = float(rng.uniform(-32.0, 120.0))
            lat_raw = float(rng.uniform(-7.2, 7.2))
            x, z = road_point(z, lat_raw)
            d = abs(lat_raw)
            dd = d - float(ditch_shift(x, z))
            if not (3.15 < dd < 6.8) or abs(z - STREAM_Z) < 2.8:
                continue
            if pad_dist(x, z) < 0.85 or math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.3:
                continue
            if seg_dist(x, z, (-3.6, OT.ZC), (-2.4, OT.ZC)) < 2.0:
                continue
            VN.put(AREA, wild_herbs[int(rng.integers(len(wild_herbs)))], x, z, ground,
                   rng.uniform(0, math.tau), rng.uniform(0.46, 0.76), sink=0.015)
            herbs += 1
    counts["herbs"] = herbs
    return counts


cover = understory()

# ------------------------------------------------------------------ the fallen tamarind and the pole


def fallen_tree():
    """Hyper-detailed, realistic, non-tree roadblock at `TREE_Z = -8.0`:
      1. Collapsed centuries-old Khmer laterite & mossy sandstone road gateway arch (`ខ្លោងទ្វារបាក់បែក`):
         standing carved west pier + shattered east pier stump + 18 sculpted, bevelled, tilted ancient
         masonry blocks, broken carved lintel stones & tumbled temple bricks spanning the entire road.
      2. Authentic 1990s Cambodian provincial road-closure barricade: 3 rusted corrugated 200L steel
         oil drums weighted with laterite stones, heavy peeling red-and-white diagonal chevron timber
         barricade beams (`M_ep2_roadblock_beam`), bent rusted galvanized post mounting a weathered
         1990s Khmer `ផ្លូវបិទ — ROAD CLOSED` metal warning board (`ep2_brand_roadblock_sign`), coiled
         rusted barbed wire, and a flickering brass/iron road-hazard kerosene lantern perched on the
         center drum!"""
    import ep2_shop_dressers as ESD
    from shop_goods import Kit, T as T_shop

    lat_m = library_material("mossy_sandstone", "M_ep2_roadblock_laterite", tile=0.70, tint=(0.44, 0.40, 0.34))
    stone_m = library_material("rough_plaster_broken", "M_ep2_roadblock_masonry", tile=0.80, tint=(0.52, 0.50, 0.45))
    brick_m = library_material("red_brick", "M_ep2_roadblock_brick", tile=0.65, tint=(0.45, 0.30, 0.24))
    drum_m = library_material("rust_coarse_01", "M_ep2_roadblock_drum", tile=0.75, tint=(0.52, 0.38, 0.30))
    wire_m = library_material("metal_plate", "M_ep2_roadblock_wire", tile=0.5, tint=(0.36, 0.34, 0.32))
    beam_m = plain("M_ep2_roadblock_beam", (0.76, 0.72, 0.65), rough=0.84)
    sign_ph = plain("M_ep2_brand_roadblock_sign", (0.72, 0.68, 0.60), rough=0.78)
    rrng = np.random.default_rng(7712)

    # 1. Brooding ancient Khmer road gateway piers flanking the road (`x = -4.25` standing, `x = +4.25` shattered!)
    gw = H(-4.25, TREE_Z) - 0.14
    box("roadblock_pier_w_base", AREA, -4.95, -3.55, TREE_Z - 0.72, TREE_Z + 0.72, gw, gw + 0.58, lat_m, edge=0.025)
    box("roadblock_pier_w_plinth", AREA, -4.78, -3.72, TREE_Z - 0.58, TREE_Z + 0.58, gw + 0.58, gw + 0.96, stone_m, edge=0.022)
    box("roadblock_pier_w_shaft", AREA, -4.64, -3.86, TREE_Z - 0.46, TREE_Z + 0.46, gw + 0.96, gw + 3.25, lat_m, edge=0.024)
    box("roadblock_pier_w_cap0", AREA, -4.82, -3.68, TREE_Z - 0.62, TREE_Z + 0.62, gw + 3.25, gw + 3.55, stone_m, edge=0.022)
    box("roadblock_pier_w_cap1", AREA, -4.68, -3.82, TREE_Z - 0.50, TREE_Z + 0.50, gw + 3.55, gw + 4.02, lat_m, edge=0.025)
    # Jagged broken arch springer stone jutting east toward the collapsed span
    o_spr = box("roadblock_arch_springer", AREA, -0.52, 0.52, -0.34, 0.34, -0.22, 0.22, stone_m, edge=0.022)
    o_spr.data.transform(Matrix.Translation((-3.45, TREE_Z, gw + 3.40)) @ Matrix.Rotation(math.radians(-14.0), 4, "Y"))
    o_spr.data.update()

    # Shattered East Gateway Pier stump (`x = +4.25`) snapped mid-shaft where the arch collapsed!
    ge = H(4.25, TREE_Z) - 0.14
    box("roadblock_pier_e_base", AREA, 3.55, 4.95, TREE_Z - 0.72, TREE_Z + 0.72, ge, ge + 0.58, lat_m, edge=0.025)
    box("roadblock_pier_e_plinth", AREA, 3.72, 4.78, TREE_Z - 0.58, TREE_Z + 0.58, ge + 0.58, ge + 0.96, stone_m, edge=0.022)
    box("roadblock_pier_e_stump", AREA, 3.86, 4.64, TREE_Z - 0.46, TREE_Z + 0.46, ge + 0.96, ge + 1.88, lat_m, edge=0.028)

    # 2. Collapsed ancient laterite & carved sandstone archway masonry piled realistically across the entire road!
    # Massive broken carved Khmer stone lintel beam wedged diagonally across the center of the rubble
    o_lintel = box("roadblock_collapsed_lintel", AREA, -1.65, 1.65, -0.36, 0.36, -0.28, 0.28, stone_m, edge=0.028)
    o_lintel.data.transform(
        Matrix.Translation((0.25, TREE_Z - 0.08, H(0.25, TREE_Z) + 0.78))
        @ Matrix.Rotation(math.radians(12.0), 4, "Z")
        @ Matrix.Rotation(math.radians(-16.0), 4, "Y")
    )
    o_lintel.data.update()

    # 18 bevelled, tilted, overlapping mossy sandstone, laterite & masonry rubble blocks sealing the roadbed
    block_specs = [
        (-3.15, -0.15, 0.42, 0.96, 0.68, 0.58, 18, -12, 8, lat_m),
        (-2.35, 0.22, 0.36, 1.08, 0.72, 0.54, -14, 10, -6, stone_m),
        (-1.42, -0.28, 0.46, 1.18, 0.74, 0.64, 9, -8, 14, lat_m),
        (-0.48, 0.30, 0.38, 1.12, 0.66, 0.56, -22, 14, -9, stone_m),
        (0.65, -0.32, 0.44, 1.24, 0.76, 0.62, 15, -16, 6, lat_m),
        (1.68, 0.18, 0.40, 1.15, 0.72, 0.58, -11, 18, -12, stone_m),
        (2.65, -0.20, 0.48, 1.22, 0.78, 0.66, 24, -14, 11, lat_m),
        (3.38, 0.24, 0.36, 0.96, 0.68, 0.52, -16, 12, -8, brick_m),
        # Upper stacked tumbled stone blocks rising to ~1.35 m height
        (-2.10, -0.18, 0.92, 0.88, 0.60, 0.48, 32, -18, 12, stone_m),
        (-0.95, 0.05, 1.02, 0.94, 0.62, 0.52, -26, 22, -14, lat_m),
        (1.15, -0.12, 0.98, 0.98, 0.64, 0.50, 19, -24, 10, stone_m),
        (2.25, 0.08, 0.96, 0.90, 0.58, 0.48, -28, 16, -15, lat_m),
        # Foreground scattered fallen bricks & smaller laterite stones around base
        (-2.75, 0.72, 0.16, 0.48, 0.36, 0.28, 42, -8, 6, brick_m),
        (-1.10, 0.84, 0.14, 0.52, 0.34, 0.26, -34, 6, -9, lat_m),
        (0.18, 0.78, 0.15, 0.46, 0.38, 0.26, 25, -11, 7, stone_m),
        (1.52, 0.82, 0.16, 0.54, 0.36, 0.28, -45, 9, -5, brick_m),
        (2.92, 0.70, 0.14, 0.48, 0.32, 0.24, 38, -7, 8, lat_m),
        (-0.15, -0.82, 0.22, 0.74, 0.48, 0.38, 14, -12, 5, stone_m),
    ]
    for bi, (bx, bdz, bh_off, bw, bd, bh, rz, ry, rx, bmat) in enumerate(block_specs):
        by = TREE_Z + bdz
        gb = H(bx, by)
        ob = box(f"roadblock_stone_{bi}", AREA, -bw * 0.5, bw * 0.5, -bd * 0.5, bd * 0.5, -bh * 0.5, bh * 0.5, bmat, edge=0.022)
        ob.data.transform(
            Matrix.Translation((bx, by, gb + bh_off))
            @ Matrix.Rotation(math.radians(rz), 4, "Z")
            @ Matrix.Rotation(math.radians(ry), 4, "Y")
            @ Matrix.Rotation(math.radians(rx), 4, "X")
        )
        ob.data.update()

    # 3. Authentic 1990s Cambodian Provincial Road-Closure Barricade (`z = TREE_Z + 1.55`):
    #    Three rusted corrugated 200L steel oil drums supporting peeling red/white chevron timber planks!
    bz = TREE_Z + 1.55
    drum_xs = (-2.35, 0.0, 2.35)
    drum_h = 0.88
    drum_r = 0.29
    for di, dx in enumerate(drum_xs):
        gd = H(dx, bz) - 0.02
        # Sculpted steel drum body with realistic rolled steel stiffening ribs & recessed lid rim
        d_prof = [
            (0.0, 0.0), (drum_r, 0.0), (drum_r + 0.012, 0.02), (drum_r, 0.045),
            (drum_r, 0.27), (drum_r + 0.014, 0.295), (drum_r, 0.32),
            (drum_r, 0.56), (drum_r + 0.014, 0.585), (drum_r, 0.61),
            (drum_r, drum_h - 0.03), (drum_r + 0.014, drum_h), (drum_r - 0.012, drum_h),
            (drum_r - 0.015, drum_h - 0.035), (0.0, drum_h - 0.035),
        ]
        od = lathe(f"roadblock_drum_{di}", AREA, d_prof, dx, bz, gd, drum_m, segments=22)
        if di == 2:
            # Slight realistic weathered tilt on the east drum
            od.rotation_euler.y = math.radians(3.5)

    # Two heavy weathered peeling red-and-white diagonal chevron timber barricade planks bolted across the drums!
    for pi, (x_a, x_b, z_off, y_off) in enumerate(((-2.85, 0.25, 0.68, 0.30), (-0.25, 2.85, 0.54, 0.32))):
        gx_mid = (x_a + x_b) * 0.5
        gb_p = H(gx_mid, bz + y_off)
        plen = x_b - x_a
        ob = box(f"roadblock_chevron_plank_{pi}", AREA, x_a, x_b, bz + y_off - 0.024, bz + y_off + 0.024,
                 gb_p + z_off - 0.11, gb_p + z_off + 0.11, beam_m, edge=0.008)
        # Clean planar UVs so our 1024x256 chevron warning stripes tile crisply along the plank!
        uv = ob.data.uv_layers.active or ob.data.uv_layers.new(name="UVMap")
        for poly in ob.data.polygons:
            for li in poly.loop_indices:
                vco = ob.data.vertices[ob.data.loops[li].vertex_index].co
                u = (vco.x - x_a) / max(plen, 0.1) * 1.4
                v = (vco.z - (gb_p + z_off - 0.11)) / 0.22
                uv.data[li].uv = (u, v)

    # Bent rusted galvanized iron signpost holding our 1990s weathered `ផ្លូវបិទ — ROAD CLOSED` metal sign!
    sx, sy = -0.10, bz + 0.08
    gs = H(sx, sy) - 0.05
    cylinder("roadblock_sign_post", AREA, sx, sy, gs, gs + 1.88, 0.026, wire_m, verts=8)
    sw, sh = 1.18, 0.74
    sy0 = gs + 1.06
    box("roadblock_sign_backing", AREA, sx - sw * 0.5, sx + sw * 0.5, sy + 0.022, sy + 0.044, sy0, sy0 + sh, wire_m, edge=0.004)
    # Front painted face facing south (+Y in Blender = oncoming player on road!)
    svs = [(sx + sw * 0.5, sy + 0.048, sy0), (sx - sw * 0.5, sy + 0.048, sy0),
           (sx - sw * 0.5, sy + 0.048, sy0 + sh), (sx + sw * 0.5, sy + 0.048, sy0 + sh)]
    mesh_object("ep2_brand_roadblock_sign", AREA, svs, [(0, 1, 2, 3)], sign_ph, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])

    # Coiled rusted barbed wire loops strung across the barricade & fallen stonework
    for wi, wz in enumerate((0.42, 0.92)):
        wpts = []
        for k in range(36):
            t = k / 35.0
            wx = -3.6 + t * 7.2
            wy = bz - 0.35 + 0.12 * math.sin(t * math.tau * 7.0 + wi)
            wzz = H(wx, wy) + wz + 0.12 * math.cos(t * math.tau * 7.0 + wi)
            wpts.append((wx, wy, wzz))
        tube(f"roadblock_barbed_wire_{wi}", AREA, wpts, 0.007, wire_m, sides=4)

    # Single flickering weathered brass/iron road-hazard kerosene warning lamp resting on the west rusted drum!
    lx, ly = -2.35, bz
    gl = H(lx, ly) - 0.02 + drum_h - 0.03
    W.model("Lantern_01", lx, ly, gl, 25, name="roadblock_hazard_lantern", height=0.28)
    empty("candle_flame_roadblock_lamp", AREA, (lx, ly, gl + 0.12))
    empty("light_flame_candle_roadblock", AREA, (lx, ly + 0.25, gl + 0.24), radius=6.4, intensity=1.45)


POLE_PINS = []       # each pole's middle insulator, for the service drops
POLE_ZS = (130.8, 117.4, 104.0, 91.0, 78.5, 65.5, 52.5, 37.0, 23.6, 10.2, -3.0)
POLES = [road_point(z, 5.15) for z in POLE_ZS]
TRANSFORMER_POLE = 5        # pole near the Neak Ta's banyan / abandoned house
LAMP_POLE = 3               # pole near the grocery / offering shop bend


def power_line():
    """Creosoted wooden poles following the curving east verge, crossarms perpendicular to
    the curve, sagging overhead lines, transformer drum and tin-shaded road lamp."""
    import taxi_roadside_details as TRD

    sm = W.SM
    wood, iron, porc, tin, bulb, wires, tank = (bmesh.new() for _ in range(7))
    prng = np.random.default_rng(77)
    tops = []
    for k, ((x, z), z_st) in enumerate(zip(POLES, POLE_ZS)):
        g = H(x, z) - 0.6
        h = 7.8 + float(prng.uniform(-0.25, 0.25))
        lean = Vector((float(prng.uniform(-0.05, 0.02)), float(prng.uniform(-0.03, 0.03)), 1.0)).normalized()
        foot = Vector((x, z, g))
        top = foot + lean * h
        TRD._cyl_bm(wood, foot, top, 0.15, 0.11, segs=10)
        arm_z = top.z - 0.45
        arm_c = Vector((top.x, top.y, arm_z))
        yaw = road_yaw(z_st)
        across = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        TRD._cyl_bm(wood, arm_c - across * 0.95, arm_c + across * 0.95, 0.055, 0.055, segs=6)
        for s in (-1, 1):
            TRD._cyl_bm(iron, arm_c + across * (s * 0.62) + Vector((0, 0, -0.04)), Vector((top.x, top.y, arm_z - 0.6)),
                        0.016, 0.016, segs=5)
        pins = []
        for s in (-0.8, 0.0, 0.8):
            p = arm_c + across * s + Vector((0, 0, 0.06))
            TRD._cyl_bm(porc, p, p + Vector((0, 0, 0.13)), 0.045, 0.03, segs=10)
            TRD._torus_bm(porc, p + Vector((0, 0, 0.05)), Vector((0, 0, 1)), 0.05, 0.012, n_maj=12, n_min=5)
            pins.append(p + Vector((0, 0, 0.12)))
        tops.append(pins)
        for j in range(9):
            q = foot + lean * (2.2 + j * 0.48)
            d = Vector((math.cos(j * 2.4), math.sin(j * 2.4), 0.0))
            TRD._cyl_bm(iron, q, q + d * 0.2, 0.011, 0.011, segs=5)
        if k == TRANSFORMER_POLE:
            pc = foot + lean * 5.2 + across * 0.35
            TRD._box_bm(wood, pc + Vector((0, 0, -0.42)), (0.7, 0.9, 0.08))
            TRD._cyl_bm(tank, pc + Vector((0, 0, -0.38)), pc + Vector((0, 0, 0.42)), 0.28, 0.28, segs=18)
            for f in range(6):
                TRD._torus_bm(tank, pc + Vector((0, 0, -0.3 + f * 0.13)), Vector((0, 0, 1)), 0.285, 0.012, n_maj=18, n_min=4)
            for s in (-0.12, 0.0, 0.12):
                b0 = pc + Vector((0, s, 0.42))
                TRD._cyl_bm(porc, b0, b0 + Vector((0, 0, 0.16)), 0.028, 0.02, segs=8)
        if k == LAMP_POLE:
            out = -across
            b0 = foot + lean * 5.0
            b1 = b0 + out * 1.35 + Vector((0, 0, 0.35))
            TRD._cyl_bm(iron, b0, b1, 0.022, 0.022, segs=6)
            TRD._cyl_bm(iron, b0 + Vector((0, 0, -0.5)), b0 + out * 0.8 + Vector((0, 0, 0.18)), 0.014, 0.014, segs=5)
            shade_top = b1 + Vector((0, 0, -0.05))
            TRD._cyl_bm(tin, shade_top, shade_top + Vector((0, 0, -0.2)), 0.04, 0.24, segs=16, cap=False)
            TRD._cyl_bm(iron, b1, b1 + Vector((0, 0, -0.12)), 0.018, 0.018, segs=6)
            bz = b1 + Vector((0, 0, -0.2))
            TRD._cyl_bm(iron, b1 + Vector((0, 0, -0.1)), bz + Vector((0, 0, 0.005)), 0.016, 0.016, segs=8)
            TRD._cyl_bm(bulb, bz, bz + Vector((0, 0, -0.08)), 0.03, 0.026, segs=10)
        collider(f"power_pole_{k}", AREA, x - 0.15, x + 0.15, z - 0.15, z + 0.15, g, g + 3.0, "teak")
    for a, c in zip(tops, tops[1:]):
        for pa, pc in zip(a, c):
            sag = 0.012 * (pc - pa).length + 0.25
            pts = [pa.lerp(pc, f / 10) - Vector((0, 0, sag * math.sin(math.pi * f / 10))) for f in range(11)]
            TRD._tube_bm(wires, pts, 0.008, segs=4)
    for name, bm, mat, smooth_ in (("power_poles", wood, sm["pole"], False), ("power_pole_iron", iron, sm["iron"], True),
                                   ("power_insulators", porc, sm["porcelain"], True),
                                   ("power_lamp_shade", tin, sm["enamel_green"], True),
                                   ("power_lamp_bulb", bulb, sm["bulb"], True),
                                   ("power_transformer", tank, sm["transformer"], True),
                                   ("power_lines", wires, sm["wire"], True)):
        TRD._bm_obj(name, bm, mat, AREA, world_uvs_fn=world_uvs, smooth=smooth_)
    POLE_PINS[:] = [pins[1] for pins in tops]
    # The snapped pole by the fallen tree.
    x, z = road_point(TREE_Z - 1.2, 5.15)
    g = H(x, z) - 0.5
    cylinder("power_pole_snapped", AREA, x, z, g, g + 2.3, 0.12, m["pole"], verts=12)
    for k in range(5):
        a = k * math.tau / 5
        tube("power_pole_splinter", AREA, [(x + 0.08 * math.cos(a), z + 0.08 * math.sin(a), g + 2.25),
                                           (x + 0.06 * math.cos(a), z + 0.06 * math.sin(a), g + 2.5 + 0.12 * k % 3)],
             0.018, m["pole"], sides=4, radius_end=0.004)
    top = Vector((x - 1.8, TREE_Z - 6.4, H(x - 1.8, TREE_Z - 6.4) + 0.18))
    tube("power_pole_fallen", AREA, [(x - 0.2, z - 0.3, g + 2.0), tuple(top)], 0.11, m["pole"], sides=12, radius_end=0.09)
    for k, a in enumerate(tops[-1]):
        mid = Vector((a[0] - 1.4 + 0.6 * k, (a[1] + TREE_Z) / 2, 1.2 - 0.3 * k))
        end = Vector((top.x - 1.2 + 0.9 * k, top.y + 0.6, H(top.x - 1.2 + 0.9 * k, top.y + 0.6) + 0.01))
        tube(f"power_wire_down_{k}", AREA, [tuple(a), tuple(mid), tuple(end)], 0.006, sm["wire"], sides=5)
    collider("power_pole_snapped", AREA, x - 0.15, x + 0.15, z - 0.15, z + 0.15, g, g + 2.3, "teak")


fallen_tree()
power_line()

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
    # Its doorway faces -y in its own frame; turned to face the curving road.
    M = Matrix.Translation((x, z, g)) @ Matrix.Rotation(-math.pi / 2 + road_yaw(11.0), 4, "Z")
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

# ------------------------------------------------------------------ Preah Vihear Chas (the abandoned forest temple)

OT.build(globals())

# ------------------------------------------------------------------ Scary Episode 1-Reference Stupa Field (`វាលចេតិយ`)


def stupa_field():
    """Haunting rural Cambodian ancient Khmer Stupa Graveyard Field (`វាលចេតិយ`) along the east
    roadside directly opposite the Old Temple (`x in [6.4..19.5], z in [-15.5..+5.5]`) plus 3
    ruined stupas flanking the north-west side of the temple. Uses Episode 1's actual sculpted,
    baked 2K Khmer stupa forms (`ep1_taxi_roadside.blend` + `ep1_area_village.blend`), dressed
    with crumbling brick-and-laterite low graveyard walls, faded ritual cloth sashes, red binding
    cords, creeping fig roots, burning bronze incense pots (`incense_smoke_stupa_*`), and
    flickering vigil beeswax candles (`candle_flame_stupa_*` + dim `light_flame_stupa_field_*`)."""
    import ep2_shop_dressers as ESD
    from shop_goods import Kit, T as T_shop

    ep1_taxi = os.path.join(ROOT, "art-source", "blender", "ep1", "ep1_taxi_roadside.blend")
    ep1_vill = os.path.join(ROOT, "art-source", "blender", "ep1", "ep1_area_village.blend")

    stupa_meshes = {}

    def _clean_stupa_mat_and_imgs(me):
        """Strips `.001`/`.002` suffixes from Episode 1 stupa material & 2K image names so
        `optimize-assets.mjs` (`HERO_BC`: `T_ep2_stupa_*_BC`) preserves ALL 6 stupas at crisp 2048px!"""
        for mi, mt in enumerate(me.materials):
            if not mt:
                continue
            clean = mt.name.rsplit(".", 1)[0] if "." in mt.name else mt.name
            existing = bpy.data.materials.get(clean)
            if existing and existing is not mt:
                me.materials[mi] = existing
                mt = existing
            else:
                mt.name = clean
            if mt.use_nodes:
                for node in mt.node_tree.nodes:
                    if node.type == "TEX_IMAGE" and node.image and "." in node.image.name:
                        clean_img = node.image.name.rsplit(".", 1)[0]
                        ex_img = bpy.data.images.get(clean_img)
                        if ex_img and ex_img is not node.image:
                            node.image = ex_img
                        else:
                            node.image.name = clean_img

    # Load FULL 16,000-triangle hero Episode 1 village stupas FIRST so foreground stupas match Episode 1 1:1!
    if os.path.exists(ep1_vill):
        hero_map = {"bell_hero": "stupa_bell", "bud_hero": "stupa_bud", "spire_broken_hero": "stupa_spire_broken"}
        with bpy.data.libraries.load(ep1_vill, link=False) as (src, dst):
            dst.meshes = [n for n in hero_map.values() if n in src.meshes]
        for key, nm in hero_map.items():
            me = bpy.data.meshes.get(nm)
            if me is not None:
                _clean_stupa_mat_and_imgs(me)
                stupa_meshes[key] = me
                stupa_meshes[key.replace("_hero", "")] = me

    # Load remaining sculpted 2K Episode 1 stupa forms (`spire`, `prang`, `bell_broken`) from ep1_taxi_roadside.blend!
    want_taxi = {
        "spire": "taxi_stupa_lod_stupa_spire",
        "prang": "taxi_stupa_lod_stupa_prang",
        "bell_broken": "taxi_stupa_lod_stupa_bell_broken",
        "bell": "taxi_stupa_lod_stupa_bell",
        "bud": "taxi_stupa_lod_stupa_bud",
        "spire_broken": "taxi_stupa_lod_stupa_spire_broken",
    }
    if os.path.exists(ep1_taxi):
        with bpy.data.libraries.load(ep1_taxi, link=False) as (src, dst):
            dst.meshes = [n for n in want_taxi.values() if n in src.meshes]
        for key, nm in want_taxi.items():
            if key in stupa_meshes:
                continue  # keep the 16K hero sculpt from ep1_area_village.blend!
            me = bpy.data.meshes.get(nm)
            if me is not None:
                _clean_stupa_mat_and_imgs(me)
                stupa_meshes[key] = me

    if not stupa_meshes:
        print("[ep2_area_road] WARNING: Episode 1 stupa blends not found; skipping stupa_field", flush=True)
        return

    srng = np.random.default_rng(1979)
    brick_m = library_material("red_brick", "M_ep2_stupa_wall_brick", tile=0.75, tint=(0.42, 0.30, 0.24))
    lime_m = library_material("rough_plaster_broken", "M_ep2_stupa_wall_lime", tile=0.85, tint=(0.46, 0.44, 0.39))
    lat_m = library_material("mossy_sandstone", "M_ep2_stupa_wall_laterite", tile=0.70, tint=(0.40, 0.38, 0.32))
    root_m = library_material("bark_brown_02", "M_ep2_stupa_fig_root", tile=0.65, tint=(0.34, 0.30, 0.24))

    # 16 haunting weathered Khmer stupas: 13 in the East Roadside Stupa Field + 3 beside the Old Temple (NW)!
    # Tuple: (x, z, form_key, scale, yaw_deg, lean_x, lean_y, dress_flags)
    placements = [
        # Front roadside row along the east clearing directly opposite Preah Vihear Chas
        (7.8, 3.6, "bell_hero", 1.04, -85, 0.02, -0.01, "sash_w,candle,smoke"),
        (8.4, -0.4, "prang", 1.12, -92, -0.015, 0.025, "sash_s,cord,candle"),
        (7.9, -4.6, "spire_broken_hero", 0.96, -78, 0.045, -0.03, "roots,smoke"),
        (8.6, -9.2, "bud_hero", 1.02, -96, -0.03, 0.02, "sash_r,candle"),
        (8.2, -13.6, "spire", 0.94, -88, 0.035, 0.03, "cord"),
        # Second staggered mid-field row emerging from the silver ground mist
        (12.4, 4.8, "spire", 0.98, -102, -0.025, -0.02, "sash_w"),
        (12.8, 1.2, "bell_broken", 0.92, -80, 0.05, 0.035, "roots"),
        (12.2, -2.8, "bud", 1.08, -94, -0.02, 0.015, "sash_s,candle,smoke"),
        (13.0, -7.2, "prang", 1.05, -86, 0.025, -0.04, "cord,roots"),
        (12.4, -11.8, "bell", 0.96, -98, -0.04, 0.02, "sash_w"),
        # Deep shadow back row framing the edge of the dark jungle
        (17.2, 2.6, "spire_broken", 1.00, -75, 0.055, -0.02, "roots"),
        (17.6, -3.6, "spire", 1.10, -90, -0.03, 0.03, "sash_r"),
        (16.8, -10.4, "bell_broken", 0.95, -105, 0.04, 0.045, "roots"),
        # North-West side beside Preah Vihear Chas along the haunted forest footpath!
        (-7.4, -12.6, "bud_hero", 0.98, 22, -0.035, 0.025, "sash_w,candle,smoke"),
        (-11.2, -14.8, "spire_broken_hero", 0.94, -15, 0.045, -0.03, "roots,cord"),
        (-13.8, -11.4, "bell", 0.90, 48, -0.025, -0.035, "sash_s"),
    ]

    K_st = Kit(dict(W.SM))
    ESD._ensure_ep2_mats(K_st)
    smoke_idx = 0
    candle_idx = 0

    for k, (sx, sz, fkey, sc, yaw_d, lx, ly, flags) in enumerate(placements):
        me = stupa_meshes.get(fkey) or stupa_meshes.get(fkey.replace("_hero", "")) or next(iter(stupa_meshes.values()))
        # Root the stupa foot firmly into the terrain across its 1.4 m base footprint
        gy = min(H(sx + dx, sz + dz) for dx in (-0.65 * sc, 0.65 * sc) for dz in (-0.65 * sc, 0.65 * sc)) - 0.06
        o = bpy.data.objects.new(f"ep2_stupa_field_{k}", me)
        AREA.objects.link(o)
        o.location = (sx, sz, gy)
        o.rotation_euler = (lx, ly, math.radians(yaw_d))
        o.scale = (sc, sc, sc)
        collider(f"stupa_field_{k}", AREA, sx - 0.72 * sc, sx + 0.72 * sc, sz - 0.72 * sc, sz + 0.72 * sc,
                 gy - 0.1, gy + 3.4 * sc, "stone")

        flag_set = set(flags.split(",")) if flags else set()

        # Red ritual binding cord wound tightly around the plinth
        if "cord" in flag_set:
            pts_c = [(sx + math.cos(t) * 0.64 * sc, sz + math.sin(t) * 0.64 * sc, gy + 0.44 * sc + (t / math.tau) * 0.035)
                     for t in np.linspace(0.0, math.tau * 4.0, 96)]
            tube(f"stupa_field_cord_{k}", AREA, pts_c, 0.0045, m["thread_red"], sides=4)

        # Creeping strangler-fig roots pouring down the masonry of broken ancient stupas
        if "roots" in flag_set:
            for rk in range(4):
                ra = rk * math.tau / 4.0 + float(srng.uniform(-0.35, 0.35))
                r_pts = [
                    (sx + math.cos(ra) * 0.36 * sc, sz + math.sin(ra) * 0.36 * sc, gy + 2.05 * sc),
                    (sx + math.cos(ra + 0.12) * 0.49 * sc, sz + math.sin(ra + 0.12) * 0.49 * sc, gy + 1.35 * sc),
                    (sx + math.cos(ra - 0.10) * 0.62 * sc, sz + math.sin(ra - 0.10) * 0.62 * sc, gy + 0.62 * sc),
                    (sx + math.cos(ra + 0.05) * 0.88 * sc, sz + math.sin(ra + 0.05) * 0.88 * sc, gy + 0.02),
                ]
                o_rt = tube(f"stupa_field_root_{k}_{rk}", AREA, r_pts, 0.036 * sc, root_m, sides=6, radius_end=0.016 * sc)
                world_uvs(o_rt)

        # Weathered sandstone offering step on the road-facing (-X) side with burning censer & vigil candles!
        if "smoke" in flag_set or "candle" in flag_set:
            ox, oz = sx - 0.88 * sc, sz
            og = H(ox, oz) - 0.03
            box(f"stupa_ledge_{k}", AREA, ox - 0.24, ox + 0.24, oz - 0.34, oz + 0.34, og - 0.08, og + 0.16, lat_m, edge=0.012)
            top_l = og + 0.16
            if "smoke" in flag_set:
                ESD._bronze_censer_filled(K_st, T_shop(ox, oz, top_l), s=0.72)
                empty(f"incense_smoke_stupa_{smoke_idx}", AREA, (ox, oz, top_l + 0.24))
                smoke_idx += 1
            if "candle" in flag_set:
                for cy_c, ch_c in ((-0.18, 0.14), (0.18, 0.115)):
                    ESD._tapered_candle(K_st, T_shop(ox - 0.02, oz + cy_c, top_l), r=0.011, h=ch_c, mat_key="pbr_beeswax_dipped")
                    empty(f"candle_flame_stupa_{candle_idx}", AREA, (ox - 0.02, oz + cy_c, top_l + ch_c + 0.014))
                    candle_idx += 1

    K_st.emit(AREA, "stupa_field_props", Matrix.Identity(4))

    # Crumbling mossy brick & laterite low graveyard boundary wall bordering the road (with a broken entry gap!)
    wall_runs = [
        ((5.85, 5.4), (5.85, 0.9)),
        ((5.85, -1.6), (5.85, -14.8)),
        ((5.85, 5.4), (16.5, 5.4)),
        ((5.85, -14.8), (16.5, -14.8)),
    ]
    for ri, ((ax, az), (bx, bz)) in enumerate(wall_runs):
        seg_v = Vector((bx - ax, bz - az, 0.0))
        n_w = max(2, int(seg_v.length / 0.85))
        ang = math.atan2(seg_v.y, seg_v.x)
        for wi in range(n_w):
            if srng.random() < 0.24:
                # Collapsed section: fallen bricks scattered in the grass!
                for bi in range(3):
                    px = ax + seg_v.x * ((wi + float(srng.random())) / n_w) + float(srng.normal(0, 0.22))
                    pz = az + seg_v.y * ((wi + float(srng.random())) / n_w) + float(srng.normal(0, 0.22))
                    gb = H(px, pz)
                    o_b = box(f"stupa_brick_{ri}_{wi}_{bi}", AREA, -0.11, 0.11, -0.055, 0.055, 0.0, 0.06, brick_m, edge=0.008)
                    o_b.data.transform(Matrix.Translation((px, pz, gb)) @ Matrix.Rotation(float(srng.uniform(0, 6.28)), 4, "Z"))
                    o_b.data.update()
                continue
            px = ax + seg_v.x * ((wi + 0.5) / n_w)
            pz = az + seg_v.y * ((wi + 0.5) / n_w)
            gw = H(px, pz) - 0.08
            wh = float(srng.uniform(0.42, 0.66))
            slen = seg_v.length / n_w + 0.02
            wmat = lime_m if srng.random() < 0.55 else brick_m
            o_w = box(f"stupa_wall_{ri}_{wi}", AREA, -slen * 0.5, slen * 0.5, -0.13, 0.13, 0.0, wh, wmat, edge=0.012)
            o_w.data.transform(Matrix.Translation((px, pz, gw)) @ Matrix.Rotation(ang, 4, "Z"))
            o_w.data.update()
            o_cap = box(f"stupa_wall_cap_{ri}_{wi}", AREA, -slen * 0.52, slen * 0.52, -0.16, 0.16, wh, wh + 0.07, lat_m, edge=0.010)
            o_cap.data.transform(Matrix.Translation((px, pz, gw)) @ Matrix.Rotation(ang, 4, "Z"))
            o_cap.data.update()
    # Two weathered laterite gate pillars flanking the broken graveyard entry facing the road!
    for gi, gz in enumerate((0.9, -1.6)):
        gg = H(5.85, gz) - 0.08
        box(f"stupa_gate_pier_{gi}", AREA, 5.55, 6.15, gz - 0.30, gz + 0.30, gg, gg + 1.38, lat_m, edge=0.018)
        box(f"stupa_gate_cap_{gi}", AREA, 5.48, 6.22, gz - 0.36, gz + 0.36, gg + 1.38, gg + 1.54, lime_m, edge=0.015)
        collider(f"stupa_gate_pier_{gi}", AREA, 5.52, 6.18, gz - 0.34, gz + 0.34, gg, gg + 1.6, "stone")

    # Eerie warm candle vigil glows illuminating the foreground stupas in the silver mist!
    empty("light_flame_stupa_field_0", AREA, (7.0, 2.4, H(7.0, 2.4) + 0.65), radius=6.8, intensity=1.25)
    empty("light_flame_stupa_field_1", AREA, (7.4, -5.8, H(7.4, -5.8) + 0.65), radius=7.2, intensity=1.15)
    empty("light_flame_stupa_field_2", AREA, (11.2, -2.8, H(11.2, -2.8) + 0.72), radius=6.5, intensity=1.05)
    print(f"[ep2_area_road] built scary Episode 1-reference Stupa Field ({len(placements)} stupas, {smoke_idx} incense censers, {candle_idx} candles)", flush=True)


stupa_field()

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


back_wall()

# ------------------------------------------------------------------ the hamlet south of the bridge

HAM.build(globals())

# ------------------------------------------------------------------ spawn markers and save

spx, spz = road_point(SPAWN_Z, 0.5)
empty("spawn_road", AREA, (spx, spz, H(spx, spz) + 0.05))
empty("spawn_shop", AREA, (-8.8, OT.ZC, OT.FLOOR))

# Episode 1's shop materials go by the village's names (M_vroad_*), so the game dresses them
# as it dresses the village road's (ep2Brands.applyRealBrands -> dressVillageRoad).
for _mt in bpy.data.materials:
    if _mt.name.startswith("M_taxi_") and _mt.users:
        _mt.name = "M_vroad_" + _mt.name[len("M_taxi_"):]


def _purge_building_intrusions():
    """Automated 3D vertex/bbox audit guaranteeing ZERO banyan aerial roots, tree branches, banana leaves,
    bamboo culms, ferns, or weeds ever float or clip inside ANY shop, house, temple, or spirit checkpoint!"""
    bpy.context.view_layer.update()
    foliage_tokens = (
        "banyan_", "tree_", "palm_", "banana_", "bamboo_",
        "forest_banyan", "forest_tree", "sugar_palm", "banana_clump", "bamboo_clump",
        "undergrowth_", "fern_", "shrub_", "anthurium", "calathea", "nettle", "weed",
        "grass_medium", "grass_bermuda", "dandelion", "celandine", "dead_",
    )

    def _is_foliage(obj):
        nm = obj.name.lower()
        if nm.startswith(("tpl_ep2_grass_", "fallen_tamarind", "banyan_band_", "neakta_", "vroad_", "home", "temple", "ep2_", "col_", "trunk_")):
            return False
        return any(tok in nm for tok in foliage_tokens)

    def _intrudes(root_obj, margin=0.35):
        nm_lo = root_obj.name.lower()
        is_grass = any(k in nm_lo for k in ("grass_medium", "grass_bermuda", "dandelion", "celandine"))
        stack = [root_obj]
        while stack:
            cur = stack.pop()
            stack.extend(cur.children)
            if cur.type != "MESH" or not cur.data or not len(cur.data.vertices):
                continue
            mw = cur.matrix_world
            # Quick bbox rejection first
            corners = [mw @ Vector(c) for c in cur.bound_box]
            xs = [c.x for c in corners]
            ys = [c.y for c in corners]
            zs = [c.z for c in corners]
            if max(zs) < -0.3 or min(zs) > 9.0:
                continue
            cx_b, cy_b = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
            rad_b = math.hypot((max(xs) - min(xs)) * 0.5, (max(ys) - min(ys)) * 0.5)
            # Purge ANY non-grass tree/banana/bamboo/fern/shrub inside the Stupa Garden!
            if not is_grass and in_stupa_garden(cx_b, cy_b, rad_b * 0.5):
                return True
            near_obbs = [o for o in PAD_OBBS if obb_dist(cx_b, cy_b, o) < rad_b + margin + 0.5]
            near_spirit = math.hypot(cx_b - SPIRIT[0], cy_b - SPIRIT[1]) < rad_b + 4.0
            if not near_obbs and not near_spirit:
                continue
            verts = cur.data.vertices
            stride = max(1, len(verts) // 320)
            for idx in range(0, len(verts), stride):
                p = mw @ verts[idx].co
                if -0.2 < p.z < 8.2:
                    if near_spirit and p.z < 5.5 and math.hypot(p.x - SPIRIT[0], p.y - SPIRIT[1]) < 3.4:
                        return True
                    for o in near_obbs:
                        if obb_dist(p.x, p.y, o) < margin:
                            return True
        return False

    def _delete_tree(root_obj):
        tc = bpy.data.objects.get("col_trunk_" + root_obj.name)
        if tc is not None:
            bpy.data.objects.remove(tc, do_unlink=True)
        for ch in list(root_obj.children):
            _delete_tree(ch)
        bpy.data.objects.remove(root_obj, do_unlink=True)

    pushed_banyans = 0
    purged = 0
    roots = [o for o in list(AREA.objects) if o.parent is None and _is_foliage(o)]
    for obj in roots:
        if obj.name not in bpy.data.objects:
            continue
        if not _intrudes(obj, margin=0.35):
            continue
        if "banyan" in obj.name.lower():
            # Push overhanging strangler fig outward away from the road until 100% clear of all roofs/shrines!
            side_sign = -1.0 if float(road_offset(obj.location.x, obj.location.y)) < 0.0 else 1.0
            tc = bpy.data.objects.get("col_trunk_" + obj.name)
            total_dx = 0.0
            for _step in range(4):
                obj.location.x += side_sign * 3.8
                total_dx += side_sign * 3.8
                obj.location.z = H(obj.location.x, obj.location.y) - 0.10
                bpy.context.view_layer.update()
                if not _intrudes(obj, margin=0.35):
                    if tc is not None:
                        tc.location.x += total_dx
                    pushed_banyans += 1
                    break
            else:
                _delete_tree(obj)
                purged += 1
        else:
            _delete_tree(obj)
            purged += 1
    # Final orphan-collider sweep: remove any `col_trunk_*` whose tree was deleted or sits inside a building/stupa garden!
    orphan_cols = 0
    for o in list(AREA.objects):
        if not o.name.startswith("col_trunk_"):
            continue
        target_name = o.name[len("col_trunk_"):]
        corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
        cx_c = sum(c.x for c in corners) / 8.0
        cy_c = sum(c.y for c in corners) / 8.0
        if target_name not in bpy.data.objects or in_stupa_garden(cx_c, cy_c, 0.25) or pad_dist(cx_c, cy_c) < 0.6:
            bpy.data.objects.remove(o, do_unlink=True)
            orphan_cols += 1
    print(f"[ep2_area_road] building intrusion audit: pushed {pushed_banyans} banyans, purged {purged} intruding foliage objects, removed {orphan_cols} orphaned trunk colliders", flush=True)


_purge_building_intrusions()

W.finish("ep2_area_road", {"trees": trees, **cover})
