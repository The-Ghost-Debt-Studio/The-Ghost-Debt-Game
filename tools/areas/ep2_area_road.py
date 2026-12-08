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
CRATER = (-8.7, TREE_Z)  # where its roots came out of the ground
SPIRIT = (6.3, 9.8)
SIGN = (3.4, -2.6)
BRIDGE = (38.6, 41.8)
PATH = [(-10.6, -5.6), (-12.4, -9.5), (-15.6, -13.8), (-20.8, -17.6), (-23.0, -22.4), (-22.0, -27.6),
        (-20.6, -31.4), (-20.0, -35.3)]
WALK = (-34.0, -4.8, WALL_Z, 5.5)   # the forest Sora can walk in, west of the road

# The hamlet south of the bridge, where the moto-dop set her down (the user, Dec 2026: "more
# shops and more houses", "coffin shop and any shop related to it", "expand the scene").
# Each building is x0 (west), x1 (east), z0 (north), z1 (south); fronts face the road.
SPAWN_Z = 97.5
SOUTH_Z = 104.0                        # the walkable road's south end; the far road goes on
FAR_N, FAR_S = -72.0, 134.0            # the road and the forest seen beyond either end
HAMLET = (-16.0, 16.0, 43.6, SOUTH_Z)  # where Sora can walk south of the bridge
COFFIN = (-13.4, -7.0, 66.4, 72.6)     # Heng's coffin shop: concrete, open front, tin lean-to
STALL = RS.footprint(RS.SHOPS[0])      # a noodle shop, Episode 1's own (ep2_road_shops.py)
HOME_W = (-15.4, -10.2, 83.6, 89.6)    # a stilt house, a lamp still lit upstairs
HOME_E = (9.8, 15.0, 74.6, 80.2)       # a stilt house left to the forest
SHOP_E = RS.footprint(RS.SHOPS[1])     # a grocery, Episode 1's own (ep2_road_shops.py)
SHRINE_TREE = (14.2, 62.0)             # the Neak Ta's banyan
MINES = (8.4, 48.6)
MILESTONE = (-4.2, 92.0)
LAND_SIGN = (8.2, 69.4)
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


PAD = (-16.6, SHOP_X + 1.95, -5.2, 3.9)
# The earth pads the hamlet's buildings stand on, each running out to the road's verge.
HAMLET_PADS = [
    (COFFIN[0] - 0.8, -5.0, COFFIN[2] - 0.8, COFFIN[3] + 0.8),
    (STALL[0] - 0.6, -5.2, STALL[2] - 0.7, STALL[3] + 0.7),
    (HOME_W[0] - 1.2, -5.4, HOME_W[2] - 1.0, HOME_W[3] + 1.4),
    (5.4, HOME_E[1] + 1.0, HOME_E[2] - 1.0, HOME_E[3] + 1.0),
    (5.2, SHOP_E[1] + 0.8, SHOP_E[2] - 0.8, SHOP_E[3] + 0.9),
]
PADS = [PAD] + HAMLET_PADS


def pad_dist(x, z):
    return min(rect_dist(x, z, p) for p in PADS)


def forest_h(x, z):
    return (0.16 * math.sin(x * 0.13 + 1.1) * math.cos(z * 0.11 - 0.4) + 0.07 * math.sin(x * 0.41 + z * 0.29 + 2.0)
            + 0.04 * math.sin(x * 0.97 - z * 0.83) - 0.05)


# The ground has no ruled lines (the user, Dec 2026: "Make all of the ground realistic don't make
# it have straight line like that"): yards spread out from the buildings in ragged, rounded
# shapes, the laterite frays into the verge, leaf litter drifts over everything's edges. The
# surfaces are mixed in the game by a mask (road / ditch mud / trodden earth, the rest forest
# floor) baked here from the same noise, as Episode 1's village mixes its mud and litter
# (src/episodes/ep2/road/roadGround.ts reads it).
GROUND_MASK = os.path.join(ROOT, "public", "assets", "ep2", "ep2_road_ground.png")
MASK_BOUNDS = (-96.0, -156.0, 176.0, 372.0)   # minX, minZ, width, depth: roadFarForest.ts OUTER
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


PAD_GROW = 1.2   # how far a yard's outline lies past its pad, on average (m)
PAD_ROUND = 1.5  # and how much more its corners are rounded off (m)


def pad_field(x, z):
    """Distance (m) outside the yards' outlines (numpy arrays or floats): each pad grown by
    PAD_GROW with its corners rounded off well beyond that (still clear of the pad's own corner),
    and its sides bent by a slow warp no larger than the growth (a building never ends up off its
    pad). Toward the road they keep the pads' own line, so the ditches in front of the buildings
    stay open."""
    raw = np.min([_rect_dist_np(x, z, r) for r in PADS], axis=0)
    wx = x + (fbm2(x, z, 31, 5.0) - 0.5) * 2.2
    wz = z + (fbm2(x, z, 37, 5.0) - 0.5) * 2.2
    k = PAD_ROUND
    inset = [(r[0] + k, r[1] - k, r[2] + k, r[3] - k) for r in PADS]
    warped = np.min([_rect_dist_np(wx, wz, r) for r in inset], axis=0) - (k + PAD_GROW)
    return raw + (warped - raw) * sstep(5.0, 7.0, np.abs(x))


def ditch_calm(x, z):
    """0 where a shop's footbridge spans the ditch (its ends rest on the banks as built), 1 away
    from them (numpy arrays or floats)."""
    calm = 1.0
    for sp in RS.SHOPS:
        zb = sp["z"] + 0.35 * sp["side"]          # ep2_road_shops.colliders: the steps at local y -0.35
        near = (1 - sstep(1.0, 3.0, np.abs(z - zb))) * (np.asarray(x) * sp["side"] > 0)
        calm = calm * (1 - near)
    return calm


def ditch_shift(x, z):
    """How far (m) the road's shoulder and ditch lie out from their straight line here, each side
    wandering on its own along the road, slow bends and shorter kinks (numpy arrays or floats);
    none at the authored ground's ends, where the game's far ground carries on straight, nor
    under the shops' footbridges."""
    side = np.where(x < 0, -50.0, 50.0)
    ends = sstep(FAR_N, FAR_N + 10.0, z) * (1 - sstep(FAR_S - 10.0, FAR_S, z))
    return ((fbm2(side, z, 41, 16.0) - 0.5) * 1.2 + (fbm2(side, z, 42, 6.0) - 0.5) * 0.5) * ends * ditch_calm(x, z)


# Rain standing in the road's ruts and potholes: x, z, half-widths.
PUDDLES = [(-1.2, 30.2, 0.9, 1.6), (0.9, 24.6, 0.6, 1.1), (-0.8, 17.5, 1.1, 0.8), (1.4, 9.6, 0.8, 1.4),
           (-1.6, 2.2, 1.2, 0.9), (0.4, -3.9, 1.5, 1.2), (-0.6, TREE_Z + 2.2, 1.8, 1.0),
           # the hamlet's: ruts churned by motos and ox carts
           (1.1, 49.0, 0.8, 1.5), (-1.3, 57.4, 1.2, 0.9), (0.6, 66.0, 1.4, 1.1), (-0.9, 74.8, 0.7, 1.6),
           (1.6, 83.2, 1.0, 0.8), (-1.4, 91.0, 1.3, 1.2), (0.3, 99.6, 0.9, 1.4), (-0.4, 110.0, 1.6, 1.0),
           (1.0, 121.0, 1.1, 1.3)]

STREAM_Z = (BRIDGE[0] + BRIDGE[1]) / 2


def gully_z(x):
    """The stream's line under the bridge: straight beneath the deck, wandering a metre or so
    either way out in the forest (numpy arrays or floats)."""
    return STREAM_Z + (fbm2(x, 0.0, 51, 14.0) - 0.5) * 4.4 * sstep(4.5, 11.0, np.abs(x))


def gully_width(x):
    """The gully's half-width scale along its length (1 under the bridge)."""
    return 1.0 + (fbm2(x, 0.0, 53, 9.0) - 0.5) * 0.7 * sstep(4.5, 11.0, np.abs(x))


def H(x, z):
    """The ground's height at runtime (x, z)."""
    d = abs(x)
    # The shoulder and ditch follow their own wandering line, the trough deeper in places and
    # silted up shallow in others; the crown keeps to the middle.
    dd = d - float(ditch_shift(x, z)) * smooth(2.0, 3.2, d)
    road = float(np.interp(dd, _PL, _PZ))
    trough = math.exp(-((dd - 4.05) / 0.45) ** 2)
    road -= 0.07 * trough * (2.0 * float(fbm2(-50.0 if x < 0 else 50.0, z, 47, 8.0)) - 1.0) * float(ditch_calm(x, z))
    h = road + (forest_h(x, z) - road) * smooth(6.6, 9.5, dd)
    # Two wheel ruts worn into the laterite, and the crown between them a little scuffed (faded
    # out toward the authored ground's ends, where the game's far ground carries on without them).
    ends = smooth(FAR_N, FAR_N + 10.0, z) * (1 - smooth(FAR_S - 10.0, FAR_S, z))
    rut = math.exp(-((d - 0.95) / 0.28) ** 2) + 0.6 * math.exp(-((d - 1.9) / 0.3) ** 2)
    h -= ends * (0.022 * rut * (0.6 + 0.8 * float(fbm2(x, z, 21, 3.0))) + 0.012 * float(fbm2(x, z, 23, 0.9)) * (1 - smooth(2.4, 3.0, d)))
    # The gully under the bridge: the stream runs east-west below the road's deck.
    gully = math.exp(-((z - float(gully_z(x))) / (1.25 * float(gully_width(x)))) ** 2)
    h -= 1.25 * gully * smooth(3.0, 4.2, d)
    # The pads under the buildings, eased into the forest floor along ragged, rounded edges.
    p = 1 - smooth(0.0, 1.6, max(0.0, float(pad_field(x, z)) - 0.6 * float(pad_reach(x, z))))
    h += (FILL - h) * p
    # The footpath is trodden a few centimetres into the litter.
    h -= 0.035 * (1 - smooth(0.4, 1.1, path_dist(x, z)))
    # The crater the fallen tamarind's roots tore out of the verge.
    h -= 0.22 * math.exp(-(((x - CRATER[0]) / 1.0) ** 2 + ((z - CRATER[1]) / 1.35) ** 2))
    # Beyond the wall: the pagoda's level, swept ground.
    h += (0.06 - h) * smooth(WALL_Z + 0.6, WALL_Z - 1.4, z) * (1 - smooth(3.0, 5.0, d)) if z < WALL_Z else 0
    return h


def ground(x, y):
    return H(x, y)


def _rect_dist_np(x, z, r):
    x0, x1, z0, z1 = r
    return np.hypot(np.maximum(np.maximum(x0 - x, 0), x - x1), np.maximum(np.maximum(z0 - z, 0), z - z1))


def _seg_dist_np(x, z, a, b):
    (ax, az), (bx, bz) = a, b
    dx, dz = bx - ax, bz - az
    t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0.0, 1.0)
    return np.hypot(x - ax - t * dx, z - az - t * dz)


def ground_weights(x, z):
    """How much of each surface lies at runtime (x, z) (numpy arrays): road (laterite), ditch
    (wet mud), yard (trodden earth), the rest forest floor. They sum to at most 1."""
    d = np.abs(x)
    pad = pad_field(x, z)
    path = np.min([_seg_dist_np(x, z, PATH[i], PATH[i + 1]) for i in range(len(PATH) - 1)], axis=0)
    side = np.where(x < 0, -50.0, 50.0)        # each side of the road wanders on its own
    shift = ditch_shift(x, z)                   # as the ground's own shoulder and trough do (H)
    # The laterite's edge wanders along the road with its shoulder and frays out into the verge;
    # leaf litter has drifted in over it, and lies in drifts here and there across the crown.
    edge = 2.9 + (fbm2(x, z, 1, 2.4) - 0.5) * 0.9 + shift
    road = 1 - sstep(edge - 0.45, edge + 0.4, d)
    road *= 1 - 0.75 * sstep(0.56, 0.78, fbm2(x, z, 4, 1.7)) * sstep(1.4, 2.7, d)
    road *= 1 - 0.35 * sstep(0.66, 0.8, fbm2(x, z, 9, 2.2)) * (1 - sstep(0.5, 1.4, np.abs(d - 1.45)))
    # The ditches: wet mud from the road's shoulder to a ragged outer bank that comes and goes,
    # silted up under leaves along some stretches; the gully's banks.
    outer = 5.15 + shift + (fbm2(x, z, 2, 1.6) - 0.5) * 1.1 + (fbm2(side, z, 43, 12.0) - 0.5) * 0.9
    ditch = sstep(edge - 0.2, edge + 0.55, d) * (1 - sstep(outer - 0.55, outer + 0.55, d))
    # Wettest down in the trough; up its banks the mud gives way to litter and washed earth.
    ditch *= 0.45 + 0.55 * np.exp(-((d - 4.05 - shift) / (0.5 + 0.3 * fbm2(side, z, 48, 5.0))) ** 2)
    ditch *= 1 - 0.6 * sstep(0.6, 0.8, fbm2(x, z, 6, 1.1))
    ditch *= 1 - 0.6 * sstep(0.5, 0.68, fbm2(side, z, 45, 7.0)) * sstep(edge + 0.5, edge + 1.3, d)
    # Each puddle lies in a ragged collar of wet, churned mud.
    wet = np.zeros_like(d)
    for px, pz, rx, rz in PUDDLES:
        near = (np.abs(x - px) < rx * 1.8 + 1.0) & (np.abs(z - pz) < rz * 1.8 + 1.0)
        if not near.any():
            continue
        r = np.hypot((x[near] - px) / (rx * 1.25 + 0.45), (z[near] - pz) / (rz * 1.25 + 0.45))
        r = r + (fbm2(x[near], z[near], 63, 0.6) - 0.5) * 0.45
        wet[near] = np.maximum(wet[near], 1 - sstep(0.7, 1.15, r))
    road = road * (1 - 0.8 * wet)
    ditch = np.maximum(ditch, 0.8 * wet)
    gz = np.abs(z - gully_z(x)) / gully_width(x)
    gully = (1 - sstep(1.5, 2.9, gz + (fbm2(x, z, 3, 1.5) - 0.5) * 1.0)) * sstep(3.0, 3.7, d)
    ditch = np.maximum(ditch, gully)
    crater = np.hypot((x - CRATER[0]) / 1.15, (z - CRATER[1]) / 1.5) + (fbm2(x, z, 8, 0.8) - 0.5) * 0.5
    ditch = np.maximum(ditch, 1 - sstep(0.7, 1.1, crater))
    # Trodden earth round the buildings, spreading out unevenly, leaves blown in over it; the
    # footpath through the forest worn to the same earth.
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
    # The shop's signboard and calendar: the game paints them (ep2Brands.ts).
    m["shop_sign_face"] = plain("M_ep2_road_shop_sign_face", (0.5, 0.1, 0.07), rough=0.6)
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
    xs = np.concatenate([np.arange(-46.0, -24.0, 1.0), np.arange(-24.0, 20.0, 0.5), np.arange(20.0, 30.01, 1.0)])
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
    # What Sora walks on: a coarser copy where she can go.
    cx = np.arange(-36.0, 17.01, 1.0)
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
    W.quad("stream_water", (-46, BRIDGE[0] - 2.4, -0.55), (30, BRIDGE[1] + 2.4, -0.55), m["water"])


terrain()

# ------------------------------------------------------------------ boundaries


def wall_line(name, x0, z0, x1, z1, h=4.0):
    x0, x1 = min(x0, x1), max(x0, x1)
    z0, z1 = min(z0, z1), max(z0, z1)
    collider("boundary_" + name, AREA, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, -1.0, h, "dirt")


# South of the bridge the hamlet opens out either side of the road (HAMLET); its south end
# looks on down the road into the mist.
hx0, hx1, hz0, hz1 = HAMLET
wall_line("south", hx0, hz1, hx1, hz1)
wall_line("hamlet_west", hx0, hz0, hx0, hz1)
wall_line("hamlet_east", hx1, hz0, hx1, hz1)
wall_line("bank_west", hx0, hz0, -3.45, hz0)
wall_line("bank_east", 3.45, hz0, hx1, hz0)
wall_line("west_lane", -5.2, 5.5, -5.2, hz0)
wall_line("west_south", -34, 5.5, -5.2, 5.5)
wall_line("west", -34, WALL_Z, -34, 5.5)
wall_line("road_north", -4.8, -44, -4.8, -9.6)
wall_line("north", -4.8, -44, 5.5, -44)
wall_line("east_a", 5.5, -44, 5.5, 7.5)
wall_line("east_notch_a", 5.5, 7.5, 7.7, 7.5)
wall_line("east_notch", 7.7, 7.5, 7.7, 12.2)
wall_line("east_notch_b", 5.5, 12.2, 7.7, 12.2)
wall_line("east_b", 5.5, 12.2, 5.5, hz0)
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
    on_road = abs(x) < 5.5 + pad and -9.6 - pad < z < HAMLET[2] + pad
    hx0, hx1, hz0, hz1 = HAMLET
    in_hamlet = hx0 - pad < x < hx1 + pad and hz0 - pad < z < hz1 + pad
    return in_forest or on_road or in_hamlet


def walk_dist(x, z):
    x0, x1, z0, z1 = WALK
    return min(rect_dist(x, z, (x0, x1, z0, z1)), rect_dist(x, z, (-5.2, 5.5, -9.6, HAMLET[2])), rect_dist(x, z, HAMLET))


def keep_clear(x, z, r):
    if abs(x) < 6.2 + r:
        return False                        # the road, its ditches and verges, end to end
    if HAMLET[2] - 1.0 < z < HAMLET[3] + 1.0 and abs(x) < 14.6 + r:
        return False                        # the hamlet's yards (its own palms and bananas are set by hand)
    if pad_dist(x, z) < 1.2 + r:
        return False
    if path_dist(x, z) < 2.2 + r:
        return False
    if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 2.8 + r:
        return False
    if abs(z - WALL_Z) < 1.8 + r and x < -4:
        return False
    if abs(z - float(gully_z(x))) < (3.2 if abs(x) < 9 else 1.8) + r:
        return False                        # the stream, in its gully
    if abs(z - TREE_Z) < 3.0 and -10 < x < 13:
        return False                        # the fallen tamarind lies here
    return True


BANYANS = [
    # (x, z, yaw, scale, lod, trunk collider): the scanned fig of Episode 1's Neak Ta shrine.
    (-26.5, WALL_Z + 4.6, 0.6, 1.0, 0, 1.4),        # beside the pagoda's back gate
    (SHRINE_TREE[0], SHRINE_TREE[1], 2.3, 1.08, 0, 1.4),   # the Neak Ta's, across from the coffin shop
    (-24.5, 70.0, 4.1, 1.15, 1, 1.4),               # over the coffin shop's roof from behind
    (-13.0, 25.5, 1.2, 0.95, 1, 0.0),               # in the forest between the bridge and the shop
    (13.5, 21.0, 5.0, 1.0, 1, 0.0),                 # behind the spirit house
    (10.5, -31.0, 3.3, 1.1, 1, 0.0),                # where the road goes on north past the tree
    (-11.5, 113.0, 0.4, 1.05, 2, 0.0),              # down the road behind her, in the mist
]


def forest():
    placed = []

    def free(x, z, r):
        return all(math.hypot(x - px, z - pz) > r + pr for px, pz, pr in placed)

    for x, z, yaw, s, lod, trunk in BANYANS:
        plant("forest_banyan", x, z, yaw, s, lod=lod, trunk=trunk)
        placed.append((x, z, 4.2 * s))
    # Sugar palms along the road's verges and round the clearings, as in every Khmer village.
    for x, z in [(-7.4, 12.5), (-8.6, 21.0), (-7.2, 30.5), (7.2, 31.5), (8.6, 22.0), (7.8, 2.0), (9.0, -16.0),
                 (-6.9, 7.8), (-17.8, 6.2), (-18.6, -6.8), (7.4, -24.0), (-7.6, -18.5),
                 # the hamlet's: by the houses, the stall and down the road beyond it
                 (-7.0, 63.4), (-15.4, 79.6), (7.0, 84.4), (16.8, 86.0), (-17.2, 94.6), (7.2, 99.8), (-7.6, 108.0),
                 (8.4, 116.0), (-8.2, 125.0), (7.0, 56.0), (-16.6, 60.4)]:
        if keep_clear(x, z, 0.1) or abs(x) > 6.6:
            near = min(path_dist(x, z), pad_dist(x, z), abs(abs(x) - 5.0))
            plant("sugar_palm", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.15), lod=0 if near < 2.5 else 1,
                  trunk=0.22)
            placed.append((x, z, 1.6))
    # Bananas in the yards' back corners and along the path's start.
    for x, z in [(-17.4, 2.6), (-17.6, -1.4), (-13.8, 5.2), (-9.4, -7.6), (-14.8, -8.4), (-24.6, -13.8),
                 (-10.6, 5.0), (8.2, 14.6), (9.4, -2.6),
                 (-15.0, 64.2), (-14.6, 75.8), (-8.6, 81.2), (-16.4, 92.0), (12.6, 72.0), (16.4, 82.6), (14.8, 96.4),
                 (-13.2, 53.4), (10.6, 86.4)]:
        if free(x, z, 1.4):
            plant("banana_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.85, 1.1),
                  lod=0 if pad_dist(x, z) < 2.0 else 1, trunk=0.0)
            placed.append((x, z, 1.3))
    # Bamboo thickets in the wet ground by the stream and behind the houses.
    for x, z in [(-12.6, 34.6), (11.0, 35.8), (-22.0, 2.4), (-31.0, -8.0), (13.5, -30.0), (-29.5, -26.5),
                 (-11.0, 47.6), (12.4, 46.8), (-18.8, 84.0), (18.6, 70.4), (17.8, 98.6), (-19.4, 102.0)]:
        if free(x, z, 2.2):
            plant("bamboo_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.2), lod=1 if walk_dist(x, z) < 8 else 2,
                  trunk=0.0)
            placed.append((x, z, 2.2))
    # The canopy: broadleaf forest, close-grown, the odd dead tree; along the road it goes on
    # past both ends into the mist, so the road never seems to stop.
    n = 0
    for z in np.arange(FAR_N + 2.0, FAR_S - 1.0, 3.5):
        for x in np.arange(-45.0, 29.5, 3.5):
            px, pz = x + rng.uniform(-1.4, 1.4), z + rng.uniform(-1.4, 1.4)
            if not keep_clear(px, pz, 0.5) or not free(px, pz, 1.7):
                continue
            wd = walk_dist(px, pz)
            beyond = (pz > HAMLET[3] or pz < -44.0) and abs(px) < 27.0
            if (wd > 26 and not beyond) or rng.random() < (0.05 if wd < 10 else 0.16):
                continue
            key = "dead" if rng.random() < 0.035 else "forest_tree_gn"
            # Full detail only where Sora brushes past; the rest at their light LODs.
            road_near = abs(px) - 4.0 if -10 < pz < HAMLET[3] else 99
            near = min(path_dist(px, pz), road_near, pad_dist(px, pz))
            lod = 0 if near < 3.0 else (1 if min(near, wd + 4.0) < 9.0 else 2)
            plant(key, px, pz, rng.uniform(0, math.tau), rng.uniform(0.72, 1.18), lod=lod)
            placed.append((px, pz, 1.7))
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
    for _ in range(30000):
        if counts["under"] >= 820:
            break
        x, z = rng.uniform(-40, 26), rng.uniform(-50, 118)
        wd = walk_dist(x, z)
        if wd > 9 or path_dist(x, z) < 1.4 or pad_dist(x, z) < 0.8 or abs(x) < 4.9:
            continue
        if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.4 or (abs(z - WALL_Z) < 0.8 and x < -4):
            continue
        kind = str(rng.choice(["fern", "fern", "fern", "shrub", "anthurium", "calathea", "nettle", "weed", "fern"]))
        src = under[kind][int(rng.integers(len(under[kind])))]
        o = VN.put(AREA, src, x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.8, 1.45))
        o.name = f"undergrowth_{kind}_{counts['under']}"
        counts["under"] += 1
    for _ in range(30000):
        if counts["litter"] >= 680:
            break
        x, z = rng.uniform(-40, 26), rng.uniform(-50, 118)
        wd = walk_dist(x, z)
        if wd > 8 or path_dist(x, z) < 1.0 or pad_dist(x, z) < 0.4 or abs(x) < 3.0:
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
    for _ in range(16000):
        if n >= 640:
            break
        x, z = rng.uniform(-8, 8), rng.uniform(-9.5, 130.0)
        d = abs(x)
        dd = d - float(ditch_shift(x, z))
        if not (3.05 < dd < 6.4) or (3.6 < dd < 4.5) or abs(z - (BRIDGE[0] + BRIDGE[1]) / 2) < 2.4:
            continue
        if pad_dist(x, z) < 0.6 or math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.1:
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
    plate = W.disc("fallen_root_plate", (-7.55, TREE_Z, 1.1), 1.45, 0.38, m["bank"], axis="x")
    W.jitter(plate, 0.12, rng)
    # The crater it left is in the ground itself (H, ground_weights): wet and dark.
    # Broken branches and leaves strewn on the road under the crown.
    branch = VN.poly_haven("dry_branches_medium_01")
    for k in range(9):
        x, z = rng.uniform(-3, 7), TREE_Z + rng.uniform(-2.6, 2.6)
        VN.put(AREA, branch[k % len(branch)], x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.9, 1.4))


POLE_PINS = []       # each pole's middle insulator, for the service drops
POLES = [(4.9, 130.8), (4.9, 117.4), (4.9, 104.0), (4.9, 86.4), (4.9, 74.6), (4.9, 63.8), (4.9, 50.4),
         (4.9, 37.0), (4.9, 23.6), (4.9, 10.2), (4.9, -3.0)]
TRANSFORMER_POLE = 5        # the pole by the Neak Ta's banyan carries the hamlet's transformer
LAMP_POLE = 3               # and the one by the grocery a bulb under a tin shade, out tonight


def power_line():
    """Creosoted wooden poles down the east verge as Episode 1's village road has them (its
    village_road.poles): each tapered and leaning a little, a crossarm braced with iron, three
    porcelain insulators, climbing spikes; a transformer drum on its platform, a lamp bracket
    over the road; three sagging lines. The last pole snapped by the tree."""
    import taxi_roadside_details as TRD

    sm = W.SM
    wood, iron, porc, tin, bulb, wires, tank = (bmesh.new() for _ in range(7))
    prng = np.random.default_rng(77)
    tops = []
    for k, (x, z) in enumerate(POLES):
        g = H(x, z) - 0.6
        h = 7.8 + float(prng.uniform(-0.25, 0.25))
        lean = Vector((float(prng.uniform(-0.05, 0.02)), float(prng.uniform(-0.03, 0.03)), 1.0)).normalized()
        foot = Vector((x, z, g))
        top = foot + lean * h
        TRD._cyl_bm(wood, foot, top, 0.15, 0.11, segs=10)
        arm_z = top.z - 0.45
        arm_c = Vector((top.x, top.y, arm_z))
        TRD._box_bm(wood, arm_c, (1.9, 0.1, 0.11))
        across = Vector((1.0, 0.0, 0.0))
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
            pc = foot + lean * 5.2 + Vector((0.35, 0.0, 0.0))
            TRD._box_bm(wood, pc + Vector((0, 0, -0.42)), (0.7, 0.9, 0.08))
            TRD._cyl_bm(tank, pc + Vector((0, 0, -0.38)), pc + Vector((0, 0, 0.42)), 0.28, 0.28, segs=18)
            for f in range(6):
                TRD._torus_bm(tank, pc + Vector((0, 0, -0.3 + f * 0.13)), Vector((0, 0, 1)), 0.285, 0.012, n_maj=18, n_min=4)
            for s in (-0.12, 0.0, 0.12):
                b0 = pc + Vector((0, s, 0.42))
                TRD._cyl_bm(porc, b0, b0 + Vector((0, 0, 0.16)), 0.028, 0.02, segs=8)
        if k == LAMP_POLE:
            out = Vector((-1.0, 0.0, 0.0))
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
        tube(f"power_wire_down_{k}", AREA, [tuple(a), tuple(mid), tuple(end)], 0.006, sm["wire"], sides=5)
    collider("power_pole_snapped", AREA, x - 0.15, x + 0.15, z - 0.15, z + 0.15, g, g + 2.3, "teak")


fallen_tree()
power_line()


def puddles():
    """Rain standing in the road's ruts and potholes, each shore a few slow lobes (not a jitter
    at every corner), in its collar of wet mud (ground_weights)."""
    for k, (x, z, rx, rz) in enumerate(PUDDLES):
        for _ in range(18):                 # the random draws the shared puddle once made, so
            rng.uniform(0, 6)               # everything placed after keeps its place
            rng.normal(0, 0.05)
        ph = np.random.default_rng(6100 + k).uniform(0, math.tau, 3)
        segs, y = 36, H(x, z) + 0.006
        verts = [(x, z, y)]
        for j in range(segs):
            a = j * math.tau / segs
            w = 0.9 + 0.14 * math.sin(2 * a + ph[0]) + 0.08 * math.sin(3 * a + ph[1]) + 0.04 * math.sin(5 * a + ph[2])
            verts.append((x + rx * w * math.cos(a), z + rz * w * math.sin(a), y))
        mesh_object(f"road_puddle_{k}", AREA, verts, [(0, 1 + j, 1 + (j + 1) % segs) for j in range(segs)], m["water"])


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

# ------------------------------------------------------------------ Ta Saing's shop


SHOP_F = FILL + 0.45                    # its floor, raised on laterite blocks above the pad
SHOP_XB = -10.62                        # its back wall (the front wall is SHOP_X)
SHOP_XV = -5.25                         # the veranda's road edge
SHOP_ZN, SHOP_ZS = SHOP_Z - SHOP_HW, SHOP_Z + SHOP_HW
SHOP_ROOF = (-11.0, -4.95, SHOP_ZN - 0.4, SHOP_ZS + 0.4, 3.1, 4.3)   # x0, x1, z0, z1, eave, ridge
SHOP_DOOR = (SHOP_Z - 0.45, SHOP_Z + 0.45)                          # the gap where boards are out
SHOP_STEPS = (SHOP_Z - 0.65, SHOP_Z + 0.65)
SHOP_TIERS = (0.12, 0.56, 1.0, 1.44, 1.88)                          # shelf board tops above the floor


def roof_y(x):
    """The underside of the shop's tin at x (the ridge runs along the road)."""
    x0, x1, _z0, _z1, eave, ridge = SHOP_ROOF
    xc = (x0 + x1) / 2
    return ridge - (ridge - eave) * abs(x - xc) / (xc - x0)


def slat_wall(name, fixed, s0, s1, along_x, top, mat, openings=(), inside=1, width=0.22, thick=0.025):
    """Vertical boards on the line `fixed` from s0 to s1, each cut square under the roof
    (`top(s)`), gapped round `openings` (o0, o1, h0, h1 above the floor), with a sill girt and a
    wall plate across the inside face (`inside`: +1 or -1 along the wall's normal)."""
    f = SHOP_F
    n = max(1, int((s1 - s0) / width))
    w = (s1 - s0) / n
    for k in range(n):
        c0, c1 = s0 + k * w + 0.004, s0 + (k + 1) * w - 0.004
        mid = (c0 + c1) / 2
        t0, t1 = top(c0) - 0.03 - f, top(c1) - 0.03 - f
        spans = [(0.0, min(t0, t1))]
        for o0, o1, h0, h1 in openings:
            if o0 < mid < o1:
                spans = [sp for p0, p1 in spans for sp in ((p0, min(p1, h0)), (max(p0, h1), p1)) if sp[1] - sp[0] > 0.02]
        for p0, p1 in spans:
            if abs(t0 - t1) > 0.004 and abs(p1 - min(t0, t1)) < 1e-6:
                # The board under the roof, its head cut to the slope of the tin.
                slanted_board(name, fixed, c0, c1, along_x, f + p0, f + t0, f + t1, mat, thick)
            elif along_x:
                box(name, AREA, c0, c1, fixed - thick / 2, fixed + thick / 2, f + p0, f + p1, mat, edge=0.003)
            else:
                box(name, AREA, fixed - thick / 2, fixed + thick / 2, c0, c1, f + p0, f + p1, mat, edge=0.003)
    g0, g1 = fixed + inside * thick / 2, fixed + inside * (thick / 2 + 0.045)
    g0, g1 = min(g0, g1), max(g0, g1)
    for h0, h1 in ((0.0, 0.09), (2.28, 2.38)):
        if along_x:
            box(name + "_girt", AREA, s0, s1, g0, g1, f + h0, f + h1, m["teak"], edge=0.005)
        else:
            box(name + "_girt", AREA, g0, g1, s0, s1, f + h0, f + h1, m["teak"], edge=0.005)
    for o0, o1, h0, h1 in openings:
        for s in (o0, o1):
            if along_x:
                box(name + "_jamb", AREA, s - 0.035, s + 0.035, fixed - 0.04, fixed + 0.04, f + h0, f + h1, m["teak"], edge=0.004)
            else:
                box(name + "_jamb", AREA, fixed - 0.04, fixed + 0.04, s - 0.035, s + 0.035, f + h0, f + h1, m["teak"], edge=0.004)
        for a, b in ((h0 - 0.05, h0), (h1, h1 + 0.05)):
            if along_x:
                box(name + "_head", AREA, o0 - 0.05, o1 + 0.05, fixed - 0.045, fixed + 0.045, f + a, f + b, m["teak"], edge=0.004)
            else:
                box(name + "_head", AREA, fixed - 0.045, fixed + 0.045, o0 - 0.05, o1 + 0.05, f + a, f + b, m["teak"], edge=0.004)


def slanted_board(name, fixed, c0, c1, along_x, y0, top0, top1, mat, thick):
    """One wall board from y0 up to a head sloping from top0 (at c0) to top1 (at c1)."""
    h = thick / 2
    pts = []
    for n in (-h, h):
        for c, t in ((c0, y0), (c1, y0), (c1, top1), (c0, top0)):
            pts.append((c, fixed + n, t) if along_x else (fixed + n, c, t))
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    if not along_x:     # the same corners wound the other way round, so every face looks out
        faces = [tuple(reversed(fc)) for fc in faces]
    return mesh_object(name, AREA, pts, faces, mat)


def footprint(o):
    """World bounds (x0, x1, z0, z1, y0, y1) of an imported model or scan."""
    bpy.context.view_layer.update()
    objs = [o] if o.type == "MESH" else []
    objs += [c for c in o.children_recursive if c.type == "MESH"]
    pts = [c.matrix_world @ Vector(v) for c in objs for v in c.bound_box]
    xs, zs, ys = [p.x for p in pts], [p.y for p in pts], [p.z for p in pts]
    return min(xs), max(xs), min(zs), max(zs), min(ys), max(ys)


def lengthwise_z(o):
    """Turns a model a quarter about its own base if its long side is not along z."""
    x0, x1, z0, z1, _y0, _y1 = footprint(o)
    if x1 - x0 > z1 - z0:
        o.rotation_euler.z += math.pi / 2
        bpy.context.view_layer.update()
    return o


def shop_frame():
    """Laterite blocks on the pad, bearers and joists, the plank floor and the veranda."""
    f = SHOP_F
    xs = (SHOP_XB + 0.08, -9.4, -8.25, SHOP_X, -6.2, -5.33)
    zs = (SHOP_ZN + 0.1, -1.4, 0.6, SHOP_ZS - 0.1)
    for x in xs:
        for z in zs:
            box("shop_footing", AREA, x - 0.17, x + 0.17, z - 0.17, z + 0.17, FILL - 0.12, f - 0.32, m["laterite"], edge=0.02)
        box("shop_bearer", AREA, x - 0.065, x + 0.065, SHOP_ZN, SHOP_ZS, f - 0.32, f - 0.2, m["teak"], edge=0.008)
    for z in np.linspace(SHOP_ZN + 0.05, SHOP_ZS - 0.05, 11):
        box("shop_joist", AREA, SHOP_XB, SHOP_XV, z - 0.035, z + 0.035, f - 0.2, f - 0.04, m["teak"], edge=0.006)
    W.deck("shop_floor", SHOP_XB, SHOP_X, SHOP_ZN, SHOP_ZS, f - 0.04, f, m["floorboards"], along_x=True)
    W.deck("shop_veranda", SHOP_X, SHOP_XV, SHOP_ZN, SHOP_ZS, f - 0.04, f - 0.004, m["planks"], along_x=False)
    collider("shop_floor", AREA, SHOP_XB, SHOP_XV, SHOP_ZN, SHOP_ZS, f - 0.3, f, "teak")


def shop_walls():
    """Board walls under the tin, closed shutters south, the front of removable boards."""
    f = SHOP_F
    xb, xf, zn, zs = SHOP_XB, SHOP_X, SHOP_ZN, SHOP_ZS
    win = (-10.2, -9.45, 0.95, 1.8)
    slat_wall("shop_wall_back", xb, zn, zs, False, lambda s: roof_y(xb), m["boards"], inside=1)
    slat_wall("shop_wall_n", zn, xb, xf, True, roof_y, m["boards"], inside=1)
    slat_wall("shop_wall_s", zs, xb, xf, True, roof_y, m["boards"], openings=[win], inside=-1)
    # The south window's leaves, pulled to but not barred: a crack of night between them.
    W.shutters("shop_shutter_s", (zs + 0.03, win[0], win[1]), f + win[2], f + win[3], m["planks"], axis="x", open_deg=7, out=1)
    box("shop_window_bar", AREA, win[0] + 0.02, win[1] - 0.02, zs - 0.05, zs - 0.02, f + 1.3, f + 1.36, m["teak"], edge=0.004)
    for x, z in ((xb, zn), (xb, zs), (xf, zn), (xf, zs)):
        box("shop_corner_post", AREA, x - 0.06, x + 0.06, z - 0.06, z + 0.06, f - 0.32, roof_y(x) - 0.03, m["teak"], edge=0.01)
    # The ridge beam, carried on the gable boards.
    xc = (SHOP_ROOF[0] + SHOP_ROOF[1]) / 2
    box("shop_ridge_beam", AREA, xc - 0.06, xc + 0.06, SHOP_ROOF[2], SHOP_ROOF[3], SHOP_ROOF[5] - 0.26, SHOP_ROOF[5] - 0.12,
        m["teak"], edge=0.01)
    # The front: numbered boards dropped into a channel, the two by the door taken out.
    d0, d1 = SHOP_DOOR
    box("shop_front_channel", AREA, xf - 0.045, xf + 0.045, zn, zs, f, f + 0.025, m["teak"], edge=0.004)
    box("shop_front_head", AREA, xf - 0.06, xf + 0.06, zn, zs, f + 2.28, f + 2.42, m["teak"], edge=0.008)
    for z in (d0 - 0.05, d1 + 0.05):
        box("shop_door_post", AREA, xf - 0.05, xf + 0.05, z - 0.05, z + 0.05, f, f + 2.28, m["teak"], edge=0.008)
    for a, b in ((zn + 0.06, d0 - 0.1), (d1 + 0.1, zs - 0.06)):
        n = max(1, round((b - a) / 0.24))
        w = (b - a) / n
        for k in range(n):
            box("shop_front_board", AREA, xf - 0.015, xf + 0.015, a + k * w + 0.003, a + (k + 1) * w - 0.003,
                f + 0.025, f + 2.28, m["planks"], edge=0.004)
    top = roof_y(xf) - 0.04
    y = f + 2.42
    while y < top - 0.02:
        box("shop_front_frieze", AREA, xf - 0.0125, xf + 0.0125, zn, zs, y + 0.003, min(y + 0.18, top) - 0.003, m["boards"],
            edge=0.003)
        y += 0.18
    # Three of the boards, lifted out and stood against the front.
    # (Each is tipped about its own centre: its foot on the veranda, its head on the front.)
    h, th = 2.25, 0.015
    for k, z in enumerate((d0 - 0.62, d0 - 0.9, d0 - 1.18)):
        lean = -0.12 - 0.02 * k
        c, sn = math.cos(lean), abs(math.sin(lean))
        cx = xf + 0.015 + 0.015 * k + th * c + h / 2 * sn
        cy = f + h / 2 * c + th * sn + 0.001
        box(f"shop_front_board_out_{k}", AREA, cx - th, cx + th, z - 0.118, z + 0.118, cy - h / 2, cy + h / 2, m["planks"],
            tilt=(0, lean, 0), edge=0.004)
    # The hasp on the door post, the padlock hung open on its staple.
    pz = d0 - 0.05
    box("shop_hasp", AREA, xf + 0.05, xf + 0.058, pz - 0.03, pz + 0.03, f + 1.04, f + 1.2, m["iron"], edge=0.002)
    tube("shop_hasp_staple", AREA, [(xf + 0.058, pz - 0.012, f + 1.08), (xf + 0.075, pz - 0.012, f + 1.08),
                                    (xf + 0.075, pz + 0.012, f + 1.08), (xf + 0.058, pz + 0.012, f + 1.08)], 0.003, m["iron"], sides=5)
    tube("shop_padlock_hung_shackle", AREA, [(xf + 0.075, pz, f + 1.08), (xf + 0.075, pz - 0.018, f + 1.07),
                                             (xf + 0.075, pz - 0.02, f + 1.04)], 0.004, m["steel"], sides=6)
    box("shop_padlock_hung", AREA, xf + 0.064, xf + 0.086, pz - 0.045, pz + 0.0, f + 0.985, f + 1.045, m["brass"], edge=0.004)
    # What she walks into.
    t = 0.07
    collider("shop_wall_back", AREA, xb - t, xb + t, zn - t, zs + t, f - 0.1, f + 3.0, "teak")
    collider("shop_wall_n", AREA, xb, xf, zn - t, zn + t, f - 0.1, f + 3.0, "teak")
    collider("shop_wall_s", AREA, xb, xf, zs - t, zs + t, f - 0.1, f + 3.0, "teak")
    collider("shop_front_n", AREA, xf - t, xf + t, zn, d0, f - 0.1, f + 3.0, "teak")
    collider("shop_front_s", AREA, xf - t, xf + t, d1, zs, f - 0.1, f + 3.0, "teak")
    collider("shop_front_head", AREA, xf - t, xf + t, d0, d1, f + 2.28, f + 3.0, "teak")
    collider("shop_front_boards_out", AREA, xf, xf + 0.38, d0 - 1.32, d0 - 0.48, f, f + 2.2, "teak")


def shop_veranda():
    """Posts and a rail on the road side, steps down to the verge, a bench and a water jar."""
    f = SHOP_F
    xf, xv, zn, zs = SHOP_X, SHOP_XV, SHOP_ZN, SHOP_ZS
    px = -5.33
    s0, s1 = SHOP_STEPS
    beam = 2.98
    posts = (zn + 0.06, s0 - 0.12, s1 + 0.12, zs - 0.06)
    for z in posts:
        box("shop_veranda_post", AREA, px - 0.06, px + 0.06, z - 0.06, z + 0.06, f - 0.32, beam - 0.12, m["teak"], edge=0.01)
        collider("shop_veranda_post", AREA, px - 0.07, px + 0.07, z - 0.07, z + 0.07, f, beam, "teak")
    box("shop_veranda_beam", AREA, px - 0.06, px + 0.06, SHOP_ROOF[2] + 0.1, SHOP_ROOF[3] - 0.1, beam - 0.12, beam,
        m["teak"], edge=0.008)

    def rail(name, a, b, along_x, fixed):
        """A top and bottom rail with flat balusters between (a..b along x or z)."""
        for h0, h1 in ((0.08, 0.13), (0.86, 0.92)):
            if along_x:
                box(name, AREA, a, b, fixed - 0.025, fixed + 0.025, f + h0, f + h1, m["teak"], edge=0.005)
            else:
                box(name, AREA, fixed - 0.025, fixed + 0.025, a, b, f + h0, f + h1, m["teak"], edge=0.005)
        n = max(1, int((b - a) / 0.15))
        for k in range(n):
            c = a + (k + 0.5) * (b - a) / n
            if along_x:
                box(name + "_baluster", AREA, c - 0.03, c + 0.03, fixed - 0.01, fixed + 0.01, f + 0.13, f + 0.86, m["planks"], edge=0.002)
            else:
                box(name + "_baluster", AREA, fixed - 0.01, fixed + 0.01, c - 0.03, c + 0.03, f + 0.13, f + 0.86, m["planks"], edge=0.002)
        if along_x:
            collider(name, AREA, a, b, fixed - 0.05, fixed + 0.05, f, f + 1.0, "teak")
        else:
            collider(name, AREA, fixed - 0.05, fixed + 0.05, a, b, f, f + 1.0, "teak")

    rail("shop_rail_front", posts[0] + 0.06, posts[1] - 0.06, False, px)
    rail("shop_rail_front", posts[2] + 0.06, posts[3] - 0.06, False, px)
    rail("shop_rail_side", xf + 0.06, px - 0.06, True, zn + 0.06)
    rail("shop_rail_side", xf + 0.06, px - 0.06, True, zs - 0.06)
    # Two treads on stringers down to the verge, worn hollow in the middle.
    foot = -4.56
    gy = min(H(foot, s0), H(foot, s1)) - 0.03
    for z in (s0 + 0.04, s1 - 0.04):
        tube("shop_step_stringer", AREA, [(foot, z, gy), (xv - 0.02, z, f - 0.06)], 0.045, m["teak"], sides=4)
    for x0, x1, top in ((-4.95, -4.66, gy + 0.18), (xv, -4.95, gy + 0.18 + (f - gy - 0.18) / 2)):
        box("shop_step_tread", AREA, x0, x1, s0, s1, top - 0.04, top, m["planks"], edge=0.005)
    ramp = mesh_object_ramp("col_shop_steps_ramp", (foot + 0.02, gy + 0.03), (xv, f + 0.005), s0, s1)
    ramp["surface"] = "teak"
    # The bench along the front, a clay jar of drinking water and its coconut-shell dipper.
    bench = lengthwise_z(W.model("painted_wooden_bench", xf + 0.3, s1 + 1.0, f, 0, name="shop_bench"))
    bx0, bx1, bz0, bz1, _by0, by1 = footprint(bench)
    print(f"[shop] bench {bx1 - bx0:.2f} x {bz1 - bz0:.2f} x {by1 - f:.2f} m", flush=True)
    room = (zs - 0.14) - (s1 + 0.25)
    if bz1 - bz0 > room:
        bench.scale = tuple(v * room / (bz1 - bz0) for v in bench.scale)
        bpy.context.view_layer.update()
        bx0, bx1, bz0, bz1, by0, by1 = footprint(bench)
        bench.location.z += f - by0
    bench.location.x += (xf + 0.04) - bx0
    bench.location.y += (s1 + 0.25) - bz0
    bx0, bx1, bz0, bz1, _by0, by1 = footprint(bench)
    collider("shop_bench", AREA, bx0, bx1, bz0, bz1, f, by1, "teak")
    jar = W.put_scan("water_jar", xf + 0.42, zn + 0.42, f, 0.7, 0.62, "shop_water_jar")
    jx0, jx1, jz0, jz1, _jy0, jy1 = footprint(jar)
    collider("shop_water_jar", AREA, jx0, jx1, jz0, jz1, f, jy1, "stone")


def mesh_object_ramp(name, bottom, top, z0, z1):
    """An invisible walking ramp from (x, y) `bottom` to `top`, z0..z1 wide."""
    (xb, yb), (xt, yt) = bottom, top
    o = mesh_object(name, AREA, [(xb, z0, yb), (xt, z0, yt), (xt, z1, yt), (xb, z1, yb)], [(0, 3, 2, 1)])
    o.hide_render = True
    return o


def shelf_unit(name, x0, x1, z0, z1, along_x, uprights):
    """Plank shelves on square uprights, standing on the floor against a wall."""
    f = SHOP_F
    top = SHOP_TIERS[-1] + 0.04
    for u in uprights:
        if along_x:
            box(name + "_upright", AREA, u - 0.022, u + 0.022, z0, z1, f, f + top, m["teak"], edge=0.004)
        else:
            box(name + "_upright", AREA, x0, x1, u - 0.022, u + 0.022, f, f + top, m["teak"], edge=0.004)
    for h in SHOP_TIERS:
        box(name + "_board", AREA, x0, x1, z0, z1, f + h - 0.025, f + h, m["planks"], edge=0.003)
    collider(name, AREA, x0, x1, z0, z1, f, f + top, "teak")


def incense_bundles(name, x, z, y, n_low=4, along="z", length=0.34):
    """Bundles of incense sticks lying stacked, each bound with a red paper band."""
    r = 0.026
    rows = [(k, 0) for k in range(n_low)] + [(k + 0.5, 1) for k in range(n_low - 1)]
    for i, (k, row) in enumerate(rows):
        cx = x + (k - (n_low - 1) / 2) * 2 * r
        cy = y + r + row * r * math.sqrt(3)
        a, b = (z - length / 2, z + length / 2)
        if along == "z":
            tube(name, AREA, [(cx, a, cy), (cx, b, cy)], r, m["incense"], sides=10)
            tube(name + "_band", AREA, [(cx, z - 0.03, cy), (cx, z + 0.03, cy)], r + 0.0015, m["thread_red"], sides=10)
        else:
            tube(name, AREA, [(a, cx, cy), (b, cx, cy)], r, m["incense"], sides=10)
            tube(name + "_band", AREA, [(z - 0.03, cx, cy), (z + 0.03, cx, cy)], r + 0.0015, m["thread_red"], sides=10)


def candle_bundle(name, x, z, y, h=0.24):
    """Seven beeswax candles stood together, tied round with red thread."""
    r = 0.011
    for k in range(7):
        a = k * math.tau / 6
        cx, cz = (x, z) if k == 6 else (x + 2 * r * math.cos(a), z + 2 * r * math.sin(a))
        cylinder(name, AREA, cx, cz, y, y + h - 0.004 * (k % 3), r, m["beeswax"], verts=10)
        cylinder(name + "_wick", AREA, cx, cz, y + h - 0.004 * (k % 3), y + h + 0.008, 0.0012, m["ink"], verts=4)
    cylinder(name + "_thread", AREA, x, z, y + h * 0.45, y + h * 0.5, 3 * r + 0.001, m["thread_red"], verts=16)


def robe_stack(name, x, z, y, n, w=0.3, d=0.3, h=0.048, mat=None):
    """Folded cloth, one fold laid on the next, a little askew."""
    for k in range(n):
        o = box(name, AREA, x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + k * h, y + (k + 1) * h, mat or m["saffron"],
                edge=0.014)
        o.rotation_euler.z = 0.04 * ((k * 37) % 5 - 2)


def alms_bowl(name, x, z, y):
    """A monk's black lacquered iron bowl, its lid on, on a woven foot ring."""
    lathe(name + "_ring", AREA, [(0.0, 0.0), (0.085, 0.0), (0.09, 0.012), (0.08, 0.02), (0.0, 0.02)], x, z, y, m["mat"], segments=24)
    lathe(name, AREA, [(0.0, 0.02), (0.06, 0.022), (0.11, 0.06), (0.128, 0.11), (0.12, 0.16), (0.11, 0.17), (0.0, 0.17)],
          x, z, y, m["lacquer_black"], segments=28)
    lathe(name + "_lid", AREA, [(0.0, 0.2), (0.03, 0.198), (0.09, 0.185), (0.115, 0.17), (0.0, 0.17)], x, z, y,
          m["lacquer_black"], segments=28)


def candy_jar(name, x, z, y, fill):
    """A glass sweet jar with a tin lid, half full of tamarind sweets or ginger."""
    lathe(name, AREA, [(0.0, 0.0), (0.066, 0.0), (0.07, 0.01), (0.07, 0.17), (0.058, 0.19), (0.045, 0.2), (0.0, 0.2)],
          x, z, y, m["glass"], segments=24)
    lathe(name + "_sweets", AREA, [(0.0, 0.004), (0.064, 0.004), (0.064, 0.1), (0.04, 0.115), (0.0, 0.118)], x, z, y,
          fill, segments=20)
    lathe(name + "_lid", AREA, [(0.0, 0.2), (0.048, 0.2), (0.05, 0.222), (0.0, 0.225)], x, z, y, m["steel"], segments=20)


def shop_counter():
    """The counter across the shop: plank front to the customer, the ledger, the abacus,
    a steelyard and its pan, a glass case of cigarettes and three sweet jars."""
    f = SHOP_F
    x0, x1, z0, z1 = -9.55, -7.55, -1.95, -1.4
    top = f + 0.95
    box("shop_counter_plinth", AREA, x0 + 0.03, x1 - 0.03, z0 + 0.05, z1 - 0.03, f, f + 0.08, m["teak"], edge=0.006)
    slat_n = int((x1 - x0) / 0.2)
    for k in range(slat_n):
        a = x0 + 0.03 + k * (x1 - x0 - 0.06) / slat_n
        b = x0 + 0.03 + (k + 1) * (x1 - x0 - 0.06) / slat_n
        box("shop_counter_front", AREA, a + 0.002, b - 0.002, z1 - 0.03, z1, f, top - 0.04, m["planks"], edge=0.003)
    for x in (x0, x1 - 0.03):
        box("shop_counter_end", AREA, x, x + 0.03, z0, z1, f, top - 0.04, m["teak"], edge=0.004)
    box("shop_counter_shelf", AREA, x0 + 0.03, x1 - 0.03, z0 + 0.02, z1 - 0.03, f + 0.4, f + 0.43, m["planks"], edge=0.003)
    box("shop_counter_top", AREA, x0 - 0.03, x1 + 0.03, z0 - 0.02, z1 + 0.03, top - 0.04, top, m["teak"], edge=0.008)
    collider("shop_counter", AREA, x0 - 0.03, x1 + 0.03, z0 - 0.02, z1 + 0.03, f, top, "teak")
    # Under the top, the keeper's side: an earthen jar of rice and the old ledgers.
    W.put_scan("jar_plain", -9.15, -1.7, f + 0.43, 0.5, 0.3, "shop_counter_jar")
    for k in range(4):
        box("shop_old_ledgers", AREA, -8.55, -8.25, -1.85, -1.6, f + 0.43 + k * 0.022, f + 0.43 + (k + 1) * 0.022 - 0.002,
            m["cover_blue"] if k % 2 else m["paper"], edge=0.002)
    # The steelyard: a hardwood beam with brass pins, its pan beside it, the counterpoise.
    tube("shop_steelyard_beam", AREA, [(-9.5, -1.52, top + 0.008), (-9.12, -1.47, top + 0.008)], 0.008, m["teak"], sides=8)
    for k in range(6):
        t = 0.2 + 0.12 * k
        p = Vector((-9.5, -1.52, top + 0.008)).lerp(Vector((-9.12, -1.47, top + 0.008)), t)
        cylinder("shop_steelyard_pin", AREA, p.x, p.y, top + 0.0155, top + 0.0165, 0.0018, m["brass"], verts=5)
    lathe("shop_steelyard_pan", AREA, [(0.0, 0.0), (0.06, 0.002), (0.095, 0.02), (0.1, 0.025), (0.096, 0.026), (0.058, 0.007),
                                       (0.0, 0.005)], -9.32, -1.76, top, m["brass"], segments=28)
    lathe("shop_steelyard_weight", AREA, [(0.0, 0.0), (0.018, 0.0), (0.02, 0.025), (0.012, 0.035), (0.004, 0.04), (0.0, 0.04)],
          -9.42, -1.43, top, m["iron"], segments=14)
    # The abacus, beads pushed to the bar where he left the last sum.
    ax, az = -8.95, -1.64
    for dz in (-0.068, 0.068):
        box("shop_abacus_frame", AREA, ax - 0.165, ax + 0.165, az + dz - 0.009, az + dz + 0.009, top, top + 0.024, m["lacquer"], edge=0.002)
    for dx in (-0.16, 0.16):
        box("shop_abacus_frame", AREA, ax + dx - 0.009, ax + dx + 0.009, az - 0.068, az + 0.068, top, top + 0.024, m["lacquer"], edge=0.002)
    box("shop_abacus_bar", AREA, ax - 0.16, ax + 0.16, az + 0.022, az + 0.03, top + 0.002, top + 0.022, m["lacquer"], edge=0.001)
    for i in range(9):
        x = ax - 0.128 + i * 0.032
        tube("shop_abacus_rod", AREA, [(x, az - 0.06, top + 0.012), (x, az + 0.06, top + 0.012)], 0.0016, m["teak"], sides=4)
        pushed = (i * 5 + 2) % 5            # beads pushed up to the bar: the last sum
        for k in range(5):
            z = az + 0.0155 - (4 - k) * 0.0125 if k >= 5 - pushed else az - 0.053 + k * 0.0125
            W.disc("shop_abacus_bead", (x, z, top + 0.012), 0.012, 0.011, m["teak"], axis="y", segs=10)
        for k in range(2):
            W.disc("shop_abacus_bead", (x, az + 0.0535 - k * 0.0125, top + 0.012), 0.012, 0.011, m["teak"], axis="y", segs=10)
    # The ledger, open where he left it.
    led = Vector((-8.45, -1.66, top))
    W.usable("shop_ledger", led.x, led.y, led.z + 0.05, lambda: W.open_book("shop_ledger_book", led, 0.38, m))
    # A glass case of cigarettes at the door end; sweet jars on its lid.
    cx0, cx1, cz0, cz1 = -8.1, -7.6, -1.9, -1.45
    ch = 0.3
    box("shop_case_base", AREA, cx0, cx1, cz0, cz1, top, top + 0.02, m["teak"], edge=0.003)
    for x, z in ((cx0, cz0), (cx0, cz1), (cx1, cz0), (cx1, cz1)):
        box("shop_case_post", AREA, x - 0.012 if x == cx1 else x, x if x == cx1 else x + 0.012,
            z - 0.012 if z == cz1 else z, z if z == cz1 else z + 0.012, top + 0.02, top + ch, m["teak"], edge=0.002)
    for a in ((cx0 + 0.003, cx1 - 0.003, cz1 - 0.006, cz1 - 0.002), (cx0 + 0.003, cx1 - 0.003, cz0 + 0.002, cz0 + 0.006),
              (cx0 + 0.002, cx0 + 0.006, cz0 + 0.003, cz1 - 0.003), (cx1 - 0.006, cx1 - 0.002, cz0 + 0.003, cz1 - 0.003)):
        box("shop_case_glass", AREA, *a, top + 0.02, top + ch - 0.01, m["glass"])
    for a in ((cx0, cx1, cz0, cz0 + 0.025), (cx0, cx1, cz1 - 0.025, cz1), (cx0, cx0 + 0.025, cz0, cz1), (cx1 - 0.025, cx1, cz0, cz1)):
        box("shop_case_lid_frame", AREA, *a, top + ch - 0.012, top + ch, m["teak"], edge=0.002)
    box("shop_case_lid_glass", AREA, cx0 + 0.025, cx1 - 0.025, cz0 + 0.025, cz1 - 0.025, top + ch - 0.008, top + ch - 0.004, m["glass"])
    for i, (x, fill) in enumerate(((-8.0, m["candy_dark"]), (-7.85, m["candy_light"]), (-7.7, m["candy_dark"]))):
        candy_jar(f"shop_sweet_jar_{i}", x, -1.67, top + ch - 0.004, fill)
    # His stool behind it.
    stool = W.model("wooden_stool_01", -8.75, -2.45, f, 15, name="shop_stool", height=0.46)
    sx0, sx1, sz0, sz1, _sy0, sy1 = footprint(stool)
    collider("shop_stool", AREA, sx0, sx1, sz0, sz1, f, sy1, "teak")


def shop_shelves():
    """Behind the counter along the north wall: kerosene, incense and candles, robes and
    white cloth, alms bowls and brass for the pagoda; on the back wall the household goods
    (their real labels are set on in the game, ep2Brands.ts)."""
    f = SHOP_F
    t = [f + h for h in SHOP_TIERS]
    nz0, nz1 = SHOP_ZN + 0.04, SHOP_ZN + 0.42
    nz = (nz0 + nz1) / 2
    shelf_unit("shop_shelf_n", -10.25, -7.4, nz0, nz1, True, (-10.23, -8.83, -7.42))
    # Bottom: two square kerosene tins and the oil can, rice-wine jars.
    for k, x in enumerate((-10.0, -9.62)):
        o = W.model("oil_tin", x, nz, t[0], 90 * k, name=f"shop_kerosene_tin_{k}", height=0.32)
    W.model("small_oil_can_01", -9.3, nz + 0.02, t[0], 30, name="shop_oil_can", height=0.17)
    W.put_scan("jar_handles", -9.05, nz, t[0], 1.1, 0.3, "shop_wine_jar")
    # Incense, then candles.
    incense_bundles("shop_incense", -9.95, nz, t[1], n_low=4)
    incense_bundles("shop_incense", -9.6, nz, t[1], n_low=3, length=0.3)
    for k, x in enumerate((-9.32, -9.17, -9.02)):
        candle_bundle(f"shop_candles_{k}", x, nz + (0.04 if k % 2 else -0.04), t[1])
    # Robes for offering, folded in their sets, and white cloth.
    robe_stack("shop_robes", -10.03, nz, t[2], 3)
    robe_stack("shop_robes", -9.68, nz, t[2], 4)
    robe_stack("shop_white_cloth", -9.33, nz, t[2], 3, w=0.26, mat=m["white_cloth"])
    # Alms bowls on their rings, the brass.
    for k, x in enumerate((-10.05, -9.76, -9.47)):
        alms_bowl(f"shop_alms_bowl_{k}", x, nz, t[3])
    W.model("brass_pot_01", -9.12, nz, t[3], 0, name="shop_brass_pot", height=0.16)
    W.model("brass_vase_02", -8.65, nz, t[3], 0, name="shop_brass_vase", height=0.22)
    W.model("brass_candleholders", -8.3, nz, t[3], 0, name="shop_brass_candles", height=0.16)
    # Up top, baskets and a crate.
    W.model("wicker_basket_01", -9.85, nz, t[4], 0, name="shop_basket_top", height=0.26)
    W.model("wooden_crate_01", -8.5, nz, t[4], 0, name="shop_crate_top", height=0.28)
    # The back wall: household goods.
    bx0, bx1 = SHOP_XB + 0.04, SHOP_XB + 0.44
    bx = (bx0 + bx1) / 2
    shelf_unit("shop_shelf_back", bx0, bx1, -1.25, 1.25, False, (-1.23, 0.0, 1.23))
    W.put_scan("jar_plain", bx, -0.9, t[0], 0.2, 0.34, "shop_back_jar")
    W.put_scan("basket_deep", bx, -0.4, t[0], 0.0, 0.3, "shop_back_basket")
    W.model("pot_enamel_01", bx, -0.85, t[3], 0, name="shop_enamel_pot", height=0.2)
    W.model("ceramic_pot", bx, -0.35, t[3], 0, name="shop_ceramic_pot", height=0.22)
    W.model("wooden_bowl_01", bx, 0.45, t[3], 0, name="shop_wooden_bowl", height=0.08)
    W.model("wicker_basket_02", bx, 0.2, t[4], 0, name="shop_basket_back", height=0.24)


def shop_corners():
    """Rice sacks in the south-west corner under a small shrine shelf, robes on a bamboo
    pole, the kerosene drum by the front, the broom, and on the back wall his calendar."""
    f = SHOP_F
    xb, zs = SHOP_XB, SHOP_ZS
    for k, (x, z, yaw, h) in enumerate(((-10.15, 2.08, 0.3, 0.5), (-9.62, 2.16, -0.4, 0.48), (-9.8, 1.58, 1.3, 0.46))):
        W.put_scan("rice_sack", x, z, f, yaw, h, f"shop_rice_sack_{k}")
    collider("shop_rice_sacks", AREA, -10.5, -9.2, 1.3, 2.5, f, f + 0.52, "dirt")
    W.put_scan("winnowing_tray", -9.1, 0.8, f, 0.4, None, "shop_winnowing_tray")
    # The shrine shelf high on the back wall: candles, an incense pot, a brass vase.
    sy = f + 1.62
    box("shop_shrine_shelf", AREA, xb + 0.015, xb + 0.33, 1.5, 2.32, sy - 0.03, sy, m["teak"], edge=0.005)
    box("shop_shrine_cloth", AREA, xb + 0.31, xb + 0.33, 1.52, 2.3, sy - 0.12, sy - 0.005, m["lacquer"], edge=0.002)
    for z in (1.58, 2.24):
        tube("shop_shrine_bracket", AREA, [(xb + 0.013, z, sy - 0.26), (xb + 0.06, z, sy - 0.14), (xb + 0.27, z, sy - 0.035)], 0.02,
             m["teak"], sides=5, radius_end=0.013)
    W.model("brass_candleholders", xb + 0.17, 1.68, sy, 90, name="shop_shrine_candles", height=0.14)
    lathe("shop_shrine_incense_pot", AREA, [(0.0, 0.0), (0.04, 0.0), (0.055, 0.02), (0.06, 0.05), (0.053, 0.055), (0.0, 0.045)],
          xb + 0.17, 1.92, sy, m["brass"], segments=20)
    for k in range(3):
        a = k * 2.1
        tube("shop_shrine_incense", AREA, [(xb + 0.17 + 0.015 * math.cos(a), 1.92 + 0.015 * math.sin(a), sy + 0.045),
                                           (xb + 0.17 + 0.022 * math.cos(a), 1.92 + 0.022 * math.sin(a), sy + 0.2)], 0.0016,
             m["incense"], sides=4)
    W.model("brass_vase_01", xb + 0.17, 2.15, sy, 0, name="shop_shrine_vase", height=0.15)
    # Robes for sale hung on a bamboo pole off the south wall.
    py, pz = f + 1.95, zs - 0.24
    for x in (-9.15, -8.15):
        tube("shop_robe_bracket", AREA, [(x, zs - 0.013, py - 0.14), (x, pz, py - 0.028), (x, pz - 0.03, py - 0.02),
                                         (x, pz - 0.032, py + 0.02)], 0.012, m["teak"], sides=5)
    tube("shop_robe_pole", AREA, [(-9.25, pz, py), (-8.05, pz, py)], 0.016, m["pole"], sides=8)
    for i, (a, b) in enumerate(((-9.08, -8.78), (-8.74, -8.46), (-8.42, -8.2))):
        cloth(f"shop_robe_hung_{i}", AREA, a, b, py - 1.05 + 0.04 * i, py + 0.014, pz, m["saffron"], folds=3, depth=0.018,
              segments=(14, 8))
    collider("shop_robes", AREA, -9.25, -8.05, pz - 0.08, zs, f + 0.85, py + 0.05, "teak")
    # The kerosene drum by the front, a hand pump in its bung and a litre measure on its lid.
    dx, dz, r = -7.62, 2.08, 0.29
    cylinder("shop_kerosene_drum", AREA, dx, dz, f, f + 0.88, r, m["rust"], verts=28)
    for h in (0.02, 0.3, 0.58, 0.86):
        cylinder("shop_kerosene_drum_hoop", AREA, dx, dz, f + h - 0.012, f + h + 0.012, r + 0.008, m["iron"], verts=28)
    cylinder("shop_kerosene_pump", AREA, dx + 0.12, dz, f + 0.88, f + 1.18, 0.018, m["iron"], verts=10)
    tube("shop_kerosene_pump_spout", AREA, [(dx + 0.12, dz, f + 1.15), (dx + 0.12, dz - 0.12, f + 1.12), (dx + 0.12, dz - 0.16, f + 1.06)],
         0.009, m["iron"], sides=6)
    tube("shop_kerosene_pump_handle", AREA, [(dx + 0.12, dz, f + 1.18), (dx + 0.06, dz + 0.02, f + 1.27)], 0.006, m["iron"], sides=5)
    lathe("shop_kerosene_measure", AREA, [(0.0, 0.0), (0.05, 0.0), (0.05, 0.13), (0.054, 0.135), (0.0, 0.004)],
          dx - 0.1, dz + 0.06, f + 0.88, m["steel"], segments=18)
    collider("shop_kerosene_drum", AREA, dx - r, dx + r, dz - r, dz + r, f, f + 0.9, "metal")
    W.put_scan("broom", -7.35, 0.7, f, 0.2, None, "shop_broom")
    # His calendar on the back wall, by the keeper's end of the counter: the game prints the
    # month on it (ep2Brands.ts).
    cz, cy, cw, chh = -2.15, f + 1.3, 0.32, 0.46

    def calendar():
        W.quad_x("shop_calendar_face", xb + 0.016, (cz - cw / 2, cy), (cz + cw / 2, cy + chh), m["calendar_face"], facing=1)
        box("shop_calendar_backing", AREA, xb + 0.0125, xb + 0.0155, cz - cw / 2, cz + cw / 2, cy, cy + chh, m["paper"])
        tube("shop_calendar_nail", AREA, [(xb + 0.0125, cz, cy + chh + 0.015), (xb + 0.04, cz, cy + chh + 0.017)], 0.0025, m["iron"], sides=5)
        tube("shop_calendar_string", AREA, [(xb + 0.017, cz - 0.06, cy + chh), (xb + 0.034, cz, cy + chh + 0.016),
                                            (xb + 0.017, cz + 0.06, cy + chh)], 0.0012, m["thread_red"], sides=4)
    W.usable("shop_calendar", xb + 0.02, cz, cy + chh / 2, calendar)


def shop_sign():
    """The signboard on the veranda beam, toward the road: the game paints the lettering on
    its face (ep2Brands.ts, `shop_sign_face`)."""
    px = -5.33
    y0, y1 = 2.56, 2.97
    z0, z1 = SHOP_Z - 1.5, SHOP_Z + 1.5
    box("shop_sign_board", AREA, px + 0.06, px + 0.085, z0, z1, y0, y1, m["boards"], edge=0.004)
    W.quad_x("shop_sign_face", px + 0.0865, (z0 + 0.02, y0 + 0.02), (z1 - 0.02, y1 - 0.02), m["shop_sign_face"], facing=1)
    for z in (z0 + 0.12, z1 - 0.12):
        cylinder("shop_sign_nail", AREA, px + 0.086, z, y1 - 0.06, y1 - 0.055, 0.008, m["iron"], verts=6)
        cylinder("shop_sign_nail", AREA, px + 0.086, z, y0 + 0.055, y0 + 0.06, 0.008, m["iron"], verts=6)


def shop():
    # (Episode 1's shop materials, W.SM, are made with the scene's own: materials().)
    shop_frame()
    shop_walls()
    shop_veranda()
    shop_counter()
    shop_shelves()
    shop_corners()
    shop_sign()
    W.tin_roof("shop_roof", *SHOP_ROOF[:4], SHOP_ROOF[4], SHOP_ROOF[5], m["rust"], m["teak"])


shop()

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

# ------------------------------------------------------------------ the hamlet south of the bridge

import ep2_road_hamlet as HAM  # noqa: E402

HAM.build(globals())

# ------------------------------------------------------------------ spawn markers and save

empty("spawn_road", AREA, (0.6, SPAWN_Z, H(0.6, SPAWN_Z) + 0.05))
empty("spawn_shop", AREA, (SHOP_X - 1.1, SHOP_Z + 1.6, FILL + 0.45))

# Episode 1's shop materials go by the village's names (M_vroad_*), so the game dresses them
# as it dresses the village road's (ep2Brands.applyRealBrands -> dressVillageRoad).
for _mt in bpy.data.materials:
    if _mt.name.startswith("M_taxi_") and _mt.users:
        _mt.name = "M_vroad_" + _mt.name[len("M_taxi_"):]

W.finish("ep2_area_road", {"trees": trees, **cover})
