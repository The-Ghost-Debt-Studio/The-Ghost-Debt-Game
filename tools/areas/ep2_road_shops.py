"""Episode 2 · Scene I hamlet roadside shops along the curving road (`ep2_road_curve.py`).

ALL FIVE authentic Cambodian roadside shops use Episode 1's full detailed shophouse builder
(`taxi_roadside_details._build_detailed_shop`) + `shop_interiors.py` + `ep2_shop_dressers.py`:
  0. Ming Nary Noodle & Iced Coffee Shop  (west, z=51.5, hw=2.75)
  1. Chheang Ly Incense & Candle Shop     (west, z=63.5, hw=2.95)
  2. Sok Heng Khmer Coffin & Funeral Shop (west, z=76.5, hw=3.15, colonial parapet + clay-tile roof)
  3. Meng Hour Offerings & Pagoda Shop    (east, z=81.0, hw=3.05)
  4. Srey Mom Grocery & Mini-Mart         (east, z=93.0, hw=2.95)

Every shop gets:
  - Episode 1's full multi-part Cambodian shophouse architecture (brick piers, cross-braced stilts,
    bevelled veranda planks, exposed rafters & 45° knee braces, corrugated zinc / terracotta clay-tile
    roof, weathered plaster facade, louvered bifold doors, bamboo rain blinds, gutters, colonial/turned
    veranda balustrades, ceramic rain jar, carved Chumneang Phteah spirit shrine)
  - Gooseneck-lit Episode 1-style enamel fascia banner, double-sided iron-braced roadside trade board,
    and weathered rusted-tin sponsor plaques (`ep2Brands.ts`)
  - Real warm tungsten & shrine interior lights (`light_flame_shop_*`) so every shop glows richly into
    Episode 1's indigo-blue night vision
  - Walkable open interiors with hollow perimeter + furniture colliders!

Blender x = runtime X (east), Blender y = runtime Z (south), z up.
"""
import math

import bpy
from mathutils import Matrix, Vector

from ep2_road_curve import road_point, road_yaw
from kit import box, empty, mesh_object, plain

FRONT = 7.12      # front wall from curving road centerline (Episode 1's SHOP_L)
RAISE = 0.259     # builder's frame above pad (interior floor ZI=0.185 above that)

# side -1: west of the road (front facing east); +1: east (front facing west).
SHOPS = [
    dict(
        trade="noodle", side=-1, z=51.5, eyaw=0.02, hw=2.75,
        open_front=True, parapet=False, tarp=True, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=False,
        banner="banner_noodle_shop", board="plaque_cambodia_beer",
        plaques=("plaque_cambodia_beer", "plaque_coca_cola"),
        posters={"hero": 1, "front": (1, 1), "side": (1, 2), "hang": (2, 1)},
    ),
    dict(
        trade="incense", side=-1, z=63.5, eyaw=-0.015, hw=2.95,
        open_front=True, parapet=False, tarp=True, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True,
        banner="banner_incense_shop", board="board_incense_brands",
        plaques=("plaque_vital_water", "plaque_coca_cola"),
        posters={"hero": 13, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
    dict(
        trade="coffin", side=-1, z=76.5, eyaw=0.015, hw=3.15,
        open_front=True, parapet=True, tarp=False, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True,
        banner="banner_coffin_shop", board="board_coffin_services",
        plaques=(),
        posters={"hero": 1, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
    dict(
        trade="offering", side=1, z=81.0, eyaw=-0.015, hw=3.05,
        open_front=True, parapet=False, tarp=True, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True,
        banner="banner_offering_shop", board="board_offering_prices",
        plaques=("plaque_cambodia_beer", "plaque_wing_telco"),
        posters={"hero": 13, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
    dict(
        trade="grocery", side=1, z=93.0, eyaw=-0.02, hw=2.95,
        open_front=True, parapet=False, tarp=False, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=False,
        banner="banner_grocery_shop", board="plaque_wing_telco",
        plaques=("plaque_wing_telco", "plaque_vital_water"),
        posters={"hero": 2, "front": (2, 2), "side": (2, 1), "hang": (2, 1)},
    ),
]


def shop_yaw(sp):
    """World rotation about Z: local +x points toward the road, local +y runs along it."""
    return road_yaw(sp["z"]) + (0.0 if sp["side"] < 0 else math.pi) + sp["eyaw"]


def matrix(sp, fill):
    """A shop's world transform tangent to the curving road at station `sp['z']`."""
    fx, fz = road_point(sp["z"], sp["side"] * FRONT)
    return Matrix.Translation((fx, fz, fill + RAISE)) @ Matrix.Rotation(shop_yaw(sp), 4, "Z")


def pad_obb(sp):
    """Oriented bounding pad `(cx, cz, yaw, hx, hz)` covering shop, veranda, and front steps."""
    M = matrix(sp, 0.0)
    c = M @ Vector((-0.68, 0.0, 0.0))
    return (float(c.x), float(c.y), shop_yaw(sp), 3.45, sp["hw"] + 0.90)


def room_aabb(sp):
    """World axis-aligned interior room box for SightZone / indoor audio checks."""
    M = matrix(sp, 0.0)
    pts = [M @ Vector((lx, ly, 0.0)) for lx in (-3.35, 0.10) for ly in (-sp["hw"], sp["hw"])]
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts))


def _rename_since(before, old, new):
    for o in bpy.data.objects:
        if o not in before and o.name.startswith(old):
            o.name = new + o.name[len(old):]


def _brand_quad_x(area, name, M, lx, y0, y1, z0, z1, mat_name):
    """Local vertical quad at `lx` facing +x (toward road) in frame `M`, kept unbatched for crisp WebP."""
    mat = bpy.data.materials.get(mat_name) or plain(mat_name, (0.35, 0.32, 0.28), rough=0.62)
    verts = [(lx, y0, z0), (lx, y1, z0), (lx, y1, z1), (lx, y0, z1)]
    o = mesh_object(name, area, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    o.matrix_world = M
    return o


def _brand_quad_y(area, name, M, ly, x0, x1, z0, z1, mat_name, facing=1):
    """Local vertical quad at `ly` facing +y or -y (perpendicular roadside hanging bracket sign)."""
    mat = bpy.data.materials.get(mat_name) or plain(mat_name, (0.35, 0.32, 0.28), rough=0.62)
    if facing > 0:
        verts = [(x1, ly, z0), (x0, ly, z0), (x0, ly, z1), (x1, ly, z1)]
    else:
        verts = [(x0, ly, z0), (x1, ly, z0), (x1, ly, z1), (x0, ly, z1)]
    o = mesh_object(name, area, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    o.matrix_world = M
    return o


def _add_branded_signage(area, idx, sp, M, sm):
    """Mounts Episode 1-style enamel banner cleanly on the gooseneck-lit fascia frame (x=2.166),
    optional double-sided hanging trade board on the iron cantilever bracket (x=2.42), and
    weathered tin sponsor plaques on the front veranda posts."""
    hw = sp["hw"]
    # 1. Gooseneck-lit overhead fascia enamel banner (matches taxi_roadside_details.py sign_bw/sign_bh!)
    bw = min(hw * 1.56, 3.84)
    bh = bw / 4.0
    z0, z1 = 2.86 - bh * 0.5, 2.86 + bh * 0.5
    _brand_quad_x(area, f"ep2_brand_{sp['banner']}", M, 2.166, -bw * 0.5, bw * 0.5, z0, z1,
                  f"M_ep2_brand_{sp['banner']}")

    # 2. Double-sided protruding roadside iron-bracket board (coffin services / incense brands / offering prices)
    if sp.get("board"):
        bs_y = hw * 0.96
        board_key = sp["board"]
        _brand_quad_y(area, f"ep2_brand_{board_key}_a", M, bs_y + 0.032, 1.94, 2.90, 1.65, 2.39,
                      f"M_ep2_brand_{board_key}", facing=1)
        _brand_quad_y(area, f"ep2_brand_{board_key}_b", M, bs_y - 0.032, 1.94, 2.90, 1.65, 2.39,
                      f"M_ep2_brand_{board_key}", facing=-1)

    # 3. Weathered rusted-tin sponsor plaques bolted physically onto real shop surfaces (zero floating!):
    #    Plaque 0 -> bolted with iron straps onto the -hw front veranda timber corner post (x=1.84).
    #    Plaque 1 -> mounted flush on the +y front plaster flank wall beside the doorway (x=0.068).
    flank_y = (0.975 + hw) * 0.5
    plaque_mounts = [
        (1.825, -hw * 0.96 + 0.14, 1.44, True),
        (0.058, flank_y, 1.62 if sp.get("skip_front_poster") else 0.80, False),
    ]
    for k, (key, (px, py, pz0, on_post)) in enumerate(zip(sp["plaques"], plaque_mounts)):
        pw, ph = 0.58, 0.44
        plate = box(f"ep2_shop_plaque_back_{idx}_{k}", area, px - 0.012, px + 0.014, py - pw * 0.5 - 0.014,
                    py + pw * 0.5 + 0.014, pz0 - 0.014, pz0 + ph + 0.014, sm["iron"], edge=0.003)
        plate.matrix_world = M
        if on_post:
            # Twin iron collar straps wrapping the corner post at (-hw*0.96, x=1.74..1.83)
            for sz in (pz0 + 0.08, pz0 + ph - 0.08):
                strap = box(f"ep2_shop_plaque_strap_{idx}_{k}", area, 1.72, px, -hw * 0.96 - 0.06,
                            py + 0.04, sz - 0.018, sz + 0.018, sm["iron"], edge=0.002)
                strap.matrix_world = M
        _brand_quad_x(area, f"ep2_brand_{key}_{sp['trade']}", M, px + 0.018, py - pw * 0.5, py + pw * 0.5,
                      pz0, pz0 + ph, f"M_ep2_brand_{key}_{sp['trade']}")


def build(area, sm, height, fill):
    """Builds and furnishes ALL FIVE curved hamlet shops using Episode 1's full architecture +
    shop_interiors + ep2_shop_dressers. Returns (drops, haunt_coords)."""
    import ep2_shop_dressers as ESD
    import shop_interiors as SI
    import taxi_roadside_details as TRD

    ESD.register()
    props, ph_props = TRD.shop_props(TRD.full_gltf_group, TRD.import_glb)
    p_verts, p_faces, p_uvs = [], [], []
    drops = []
    haunts = {}

    for idx, sp in enumerate(SHOPS):
        before = set(bpy.data.objects)
        M = matrix(sp, fill)

        def ground_z(lx, ly, M=M):
            w = M @ Vector((lx, ly, 0.0))
            return height(w.x, w.y) - M.translation.z

        spec = dict(sp, village=True, ground_z=ground_z)
        drops.append(TRD._build_detailed_shop(area, M, sm, props, ph_props, p_verts, p_faces, p_uvs, spec, idx))
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.name.startswith("taxi_road_anchor_"):
                bpy.data.objects.remove(o, do_unlink=True)
        _rename_since(before, "taxi_road_", "vroad_")
        _add_branded_signage(area, idx, sp, M, sm)

        # Export exact haunt spot coordinates from the shop's curved frame
        if sp["trade"] == "coffin":
            haunts["haunt_open_coffin"] = tuple(M @ Vector((-1.62, -0.35, 1.28)))
            haunts["haunt_coffin_doorway"] = tuple(M @ Vector((0.35, 0.0, 1.25)))
        elif sp["trade"] == "incense":
            haunts["haunt_incense_shop"] = tuple(M @ Vector((-0.6, 0.0, 1.25)))
        elif sp["trade"] == "offering":
            haunts["haunt_offering_shop"] = tuple(M @ Vector((-0.6, 0.0, 1.25)))

        # Warm glowing practical lighting for Noodle & Grocery too (Coffin/Incense/Offering add theirs in dress_*)
        if sp["trade"] in ("noodle", "grocery"):
            p_in = M @ Vector((-1.42, 0.0, 2.38))
            p_ver = M @ Vector((1.10, 0.08, 2.28))
            empty(f"light_flame_shop_{idx}_{sp['trade']}_in", area, tuple(p_in), radius=6.4, intensity=2.0)
            empty(f"light_flame_shop_{idx}_{sp['trade']}_ver", area, tuple(p_ver), radius=5.6, intensity=1.45)

    if p_verts:
        TRD._mesh_uv("vroad_khmer_posters", p_verts, p_faces, p_uvs, sm["posters"], area, smooth=True)

    # Wire real practical warm flame/lamp markers from shop_interiors & ep2_shop_dressers!
    def add_shop_light(name, world_pt, watts, colour):
        intensity = max(0.85, min(2.4, watts * 0.95))
        radius = 5.4 if watts < 1.6 else 6.8
        empty(f"light_flame_{name}", area, tuple(world_pt), radius=radius, intensity=intensity)

    SI.dress(area, [(idx, sp, matrix(sp, fill)) for idx, sp in enumerate(SHOPS)], sm, add_shop_light)

    for grp in [*props.values(), *ph_props.values()]:
        for o in grp:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
    for idx, sp in enumerate(SHOPS):
        colliders(area, idx, sp, matrix(sp, fill))
    return drops, haunts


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


# Solid furniture footprints per trade so Sora navigates smoothly inside every open shop!
_INTERIOR_SOLIDS = {
    "noodle": [
        ("shelves", -3.30, -2.80, -1.92, -0.58, 0.18, 2.05),
        ("crates", -3.30, -1.85, 0.68, 2.05, 0.18, 1.15),
    ],
    "incense": [
        ("shelves_b", -3.30, -2.75, -1.60, 1.60, 0.18, 2.15),
        ("shelves_n", -2.55, -1.05, -2.92, -2.45, 0.18, 1.85),
        ("counter", -1.68, -0.82, 0.92, 2.40, 0.18, 1.12),
    ],
    "coffin": [
        ("shelves_b", -3.30, -2.75, -1.30, 2.15, 0.18, 2.15),
        ("coffin_hero", -2.02, -1.22, -1.38, 0.68, 0.18, 1.35),
        ("coffin_orn", -2.06, -1.30, 0.70, 2.75, 0.18, 1.55),
        ("workbench", -2.50, -1.45, -2.85, -1.68, 0.18, 1.05),
    ],
    "offering": [
        ("shelves_b", -3.30, -2.75, -1.65, 1.65, 0.18, 2.15),
        ("shelves_n", -2.55, -1.08, -3.02, -2.55, 0.18, 1.85),
        ("counter", -1.68, -0.82, 0.94, 2.44, 0.18, 1.12),
    ],
    "grocery": [
        ("shelves_b", -3.30, -2.75, -1.52, 1.52, 0.18, 2.15),
        ("shelves_n", -2.58, -1.22, -2.92, -2.50, 0.18, 1.80),
        ("counter", -1.72, -0.88, 0.78, 2.30, 0.18, 1.12),
    ],
}


def colliders(area, idx, sp, M):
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
    for sid, x0, x1, y0, y1, z0, z1 in _INTERIOR_SOLIDS.get(sp["trade"], ()):
        _local_box(area, f"{n}_furn_{sid}", M, x0, x1, y0, y1, z0, z1)

    def world(lx, ly, lz):
        return tuple(M @ Vector((lx, ly, lz)))

    _ramp(area, f"{n}_steps", world(2.56, step_y, -0.249), world(1.93, step_y, deck), half)
