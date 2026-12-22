"""Episode 2 · Scene I hamlet roadside shops along the curving road (`ep2_road_curve.py`).

ONLY THREE authentic Cambodian ritual/funeral shops remain — all expanded into complex,
walkable multi-room & side-annex layouts built on Episode 1's shophouse architecture
(`taxi_roadside_details._build_detailed_shop`) + `shop_interiors.py` + `ep2_shop_dressers.py`:
  0. Chheang Ly Incense & Candle Shop     (west, z=60.5, hw=3.15 + Rear Drying Room + North Coil Annex)
  1. Sok Heng Khmer Coffin & Funeral Shop (west, z=76.5, hw=3.25 + Rear Joinery Workshop + North Timber Annex)
  2. Meng Hour Offerings & Pagoda Shop    (east, z=84.5, hw=3.15 + Rear Baisey Weaving Room + South Floral Porch)

Every shop carries Episode 1-style hand-painted 1990s weathered sheet-metal Khmer folk posters
(overhead gooseneck-lit fascia banner, double-sided protruding roadside bracket sign, framed
front flank poster, and approach-side annex wall poster — zero clean digital cards or sponsor plaques),
warm practical lighting across every room, and complete hollow walkable colliders.

Blender x = runtime X (east), Blender y = runtime Z (south), z up.
"""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from ep2_road_curve import road_point, road_yaw
from kit import box, empty, library_material, mesh_object, plain, world_uvs

FRONT = 7.12      # front wall from curving road centerline (Episode 1's SHOP_L)
RAISE = 0.259     # builder's frame above pad (interior floor ZI=0.185 above that)

# side -1: west of the road (front facing east); +1: east (front facing west).
SHOPS = [
    dict(
        trade="incense", side=-1, z=60.5, eyaw=-0.015, hw=3.15,
        rear_d=4.20, annex_w=2.60,
        back_arch=(-0.82, 0.82, 2.38),
        side_arch=(-1, -2.42, -0.98, 2.34),
        open_front=True, parapet=False, tarp=False, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True, no_rain_jar=True, custom_side_window=True,
        banner="banner_incense_shop", board="board_incense_brands",
        wall_poster="poster_incense_wall",
        posters={"hero": 13, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
    dict(
        trade="coffin", side=-1, z=76.5, eyaw=0.015, hw=3.25,
        rear_d=4.40, annex_w=2.60,
        back_arch=(-0.85, 0.85, 2.38),
        side_arch=(-1, -2.42, -0.98, 2.34),
        open_front=True, parapet=True, tarp=False, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True, no_rain_jar=True, custom_side_window=True,
        banner="banner_coffin_shop", board="board_coffin_services",
        wall_poster="poster_coffin_wall",
        posters={"hero": 1, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
    dict(
        trade="offering", side=1, z=84.5, eyaw=-0.015, hw=3.15,
        rear_d=4.20, annex_w=2.60,
        back_arch=(-0.82, 0.82, 2.38),
        side_arch=(-1, -2.42, -0.98, 2.34),
        open_front=True, parapet=False, tarp=True, fluoro=False, dim=False,
        custom_signage=True, skip_front_poster=True, no_rain_jar=True, custom_side_window=True,
        banner="banner_offering_shop", board="board_offering_prices",
        wall_poster="poster_offering_wall",
        posters={"hero": 13, "front": (1, 2), "side": (1, 2), "hang": (1, 2)},
    ),
]


def _shop_style_mats(trade, base_sm):
    """Creates a completely distinct, weathered, atmospheric rural Cambodian PBR material palette
    for each of the 3 shops so no two shops share cloned wall, shutter, roof, or timber textures:
      - `incense`:  soot-aged dark hardwood planks, weathered red-brick dado, rusted corrugated zinc,
                    deep mahogany-oxblood shutters.
      - `coffin`:   crumbling damp colonial ochre-grey stucco, terracotta Marseille clay tiles,
                    faded oxidized teal-green colonial louvered shutters, aged dark teak framing.
      - `offering`: warm weathered rural hardwood timber pavilion, dark galvanized tin awning,
                    aged olive-teak louvered shutters & rich dark timber deck.
    """
    sm = dict(base_sm)

    def lib(mat_name, folder, tile=1.0, tint=None, colour=None):
        mt = bpy.data.materials.get(mat_name)
        if mt is None:
            kw = {"tile": tile}
            if tint is not None:
                kw["tint"] = tint
            if colour is not None:
                kw["colour"] = colour
            mt = library_material(folder, name=mat_name, **kw)
        return mt

    if trade == "incense":
        sm["planks"] = lib("M_ep2_shop_incense_planks", "dark_wooden_planks", tile=1.35, tint=(0.58, 0.48, 0.40))
        sm["dark_wood"] = lib("M_ep2_shop_incense_posts", "dark_wood", tile=1.1, tint=(0.46, 0.36, 0.28))
        sm["shutter"] = lib("M_ep2_shop_incense_shutter", "wood_shutter", tile=0.75, colour=(0.24, 0.11, 0.08))
        sm["tin"] = lib("M_ep2_shop_incense_tin", "rusty_metal", tile=1.4, tint=(0.64, 0.50, 0.42))
        sm["brick"] = lib("M_ep2_shop_incense_brick", "red_brick", tile=1.05, tint=(0.58, 0.42, 0.34))
        sm["deck"] = lib("M_ep2_shop_incense_deck", "old_planks_02", tile=1.25, tint=(0.54, 0.44, 0.36))
    elif trade == "coffin":
        sm["plaster"] = lib("M_ep2_shop_coffin_plaster", "rough_plaster_broken", tile=1.6, tint=(0.62, 0.59, 0.52))
        sm["planks"] = lib("M_ep2_shop_coffin_planks", "weathered_planks", tile=1.35, tint=(0.50, 0.44, 0.38))
        sm["dark_wood"] = lib("M_ep2_shop_coffin_posts", "rosewood_veneer1", tile=1.1, tint=(0.38, 0.30, 0.26))
        sm["shutter"] = lib("M_ep2_shop_coffin_shutter", "wood_shutter", tile=0.75, colour=(0.14, 0.25, 0.22))
        sm["clay_tile"] = lib("M_ep2_shop_coffin_tile", "clay_roof_tiles_02", tile=1.25, tint=(0.62, 0.34, 0.24))
        sm["deck"] = lib("M_ep2_shop_coffin_deck", "dark_wooden_planks", tile=1.3, tint=(0.56, 0.46, 0.38))
    elif trade == "offering":
        sm["planks"] = lib("M_ep2_shop_offering_planks", "weathered_brown_planks", tile=1.35, tint=(0.74, 0.62, 0.48))
        sm["dark_wood"] = lib("M_ep2_shop_offering_posts", "dark_wood", tile=1.1, tint=(0.58, 0.46, 0.34))
        sm["shutter"] = lib("M_ep2_shop_offering_shutter", "wood_shutter", tile=0.75, colour=(0.28, 0.20, 0.12))
        sm["tin"] = lib("M_ep2_shop_offering_tin", "metal_plate", tile=1.45, tint=(0.52, 0.50, 0.46))
        sm["deck"] = lib("M_ep2_shop_offering_deck", "stair_planks", tile=1.25, tint=(0.68, 0.56, 0.44))
    return sm


def shop_yaw(sp):
    """World rotation about Z: local +x points toward the road, local +y runs along it."""
    return road_yaw(sp["z"]) + (0.0 if sp["side"] < 0 else math.pi) + sp["eyaw"]


def matrix(sp, fill):
    """A shop's world transform tangent to the curving road at station `sp['z']`."""
    fx, fz = road_point(sp["z"], sp["side"] * FRONT)
    return Matrix.Translation((fx, fz, fill + RAISE)) @ Matrix.Rotation(shop_yaw(sp), 4, "Z")


def pad_obb(sp):
    """Oriented bounding pad `(cx, cz, yaw, hx, hz)` covering main hall, rear wing, side annex & steps."""
    M = matrix(sp, 0.0)
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    hw = sp["hw"]
    x0, x1 = -3.25 - rear_d - 0.55, 2.65
    y0, y1 = -hw - annex_w - 0.55, hw + 0.65
    c = M @ Vector(((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.0))
    return (float(c.x), float(c.y), shop_yaw(sp), (x1 - x0) * 0.5, (y1 - y0) * 0.5)


def room_aabb(sp):
    """World axis-aligned interior room box covering main hall, rear room & covered side annex."""
    M = matrix(sp, 0.0)
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    hw = sp["hw"]
    pts = [
        M @ Vector((lx, ly, 0.0))
        for lx in (-3.25 - rear_d, 0.15)
        for ly in (-hw - annex_w, hw)
    ]
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts))


def _rename_since(before, old, new):
    for o in bpy.data.objects:
        if o not in before and o.name.startswith(old):
            o.name = new + o.name[len(old):]


def _brand_quad_x(area, name, M, lx, y0, y1, z0, z1, mat_name):
    """Local vertical quad at `lx` facing +x (toward road) in frame `M`, kept unbatched for crisp WebP."""
    mat = bpy.data.materials.get(mat_name) or plain(mat_name, (0.45, 0.42, 0.36), rough=0.68)
    verts = [(lx, y0, z0), (lx, y1, z0), (lx, y1, z1), (lx, y0, z1)]
    o = mesh_object(name, area, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    o.matrix_world = M
    return o


def _brand_quad_y(area, name, M, ly, x0, x1, z0, z1, mat_name, facing=1):
    """Local vertical quad at `ly` facing +y or -y (roadside bracket sign or annex approach wall)."""
    mat = bpy.data.materials.get(mat_name) or plain(mat_name, (0.45, 0.42, 0.36), rough=0.68)
    if facing > 0:
        verts = [(x1, ly, z0), (x0, ly, z0), (x0, ly, z1), (x1, ly, z1)]
    else:
        verts = [(x0, ly, z0), (x1, ly, z0), (x1, ly, z1), (x0, ly, z1)]
    o = mesh_object(name, area, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    o.matrix_world = M
    return o


def _add_branded_signage(area, idx, sp, M, sm):
    """Mounts Episode 1-style weathered hand-painted 1990s Khmer folk posters on every shop:
      1. Overhead gooseneck-lit fascia banner (2048x560 aspect)
      2. Double-sided protruding roadside iron-bracket board (1024x768)
      3. Framed portrait front flank wall poster (768x1024) facing the road
      4. Framed portrait approach-side wall poster mounted on the expanded annex's solid side wall
    """
    hw = sp["hw"]
    annex_w = sp.get("annex_w", 2.6)
    # 1. Overhead fascia hand-painted tin banner (matches taxi_roadside_details.py sign_bw/sign_bh!)
    bw = min(hw * 1.56, 4.0)
    bh = bw * 560.0 / 2048.0
    z0, z1 = 2.86 - bh * 0.5, 2.86 + bh * 0.5
    _brand_quad_x(area, f"ep2_brand_{sp['banner']}", M, 2.166, -bw * 0.5, bw * 0.5, z0, z1,
                  f"M_ep2_brand_{sp['banner']}")

    # 2. Double-sided protruding roadside iron-bracket board
    if sp.get("board"):
        bs_y = hw * 0.96
        board_key = sp["board"]
        _brand_quad_y(area, f"ep2_brand_{board_key}_a", M, bs_y + 0.032, 1.94, 2.90, 1.65, 2.39,
                      f"M_ep2_brand_{board_key}", facing=1)
        _brand_quad_y(area, f"ep2_brand_{board_key}_b", M, bs_y - 0.032, 1.94, 2.90, 1.65, 2.39,
                      f"M_ep2_brand_{board_key}", facing=-1)

    # 3. Framed portrait Episode 1-style front flank wall poster (+y side beside doorway)
    poster_key = sp.get("wall_poster")
    if poster_key:
        flank_y = (0.975 + hw) * 0.5
        pw, ph = 0.96, 1.28
        pz0 = 1.12
        # Dark-wood signboard molding backing & perimeter frame flush against front wall (x=0.055)
        frame = box(f"ep2_shop_poster_frame_{idx}_front", area, 0.050, 0.072,
                    flank_y - pw * 0.5 - 0.04, flank_y + pw * 0.5 + 0.04,
                    pz0 - 0.04, pz0 + ph + 0.04, sm["dark_wood"], edge=0.005)
        frame.matrix_world = M @ Matrix.Translation(frame.location)
        _brand_quad_x(area, f"ep2_brand_{poster_key}_a", M, 0.076,
                      flank_y - pw * 0.5, flank_y + pw * 0.5, pz0, pz0 + ph,
                      f"M_ep2_brand_{poster_key}")

        # 4. Framed approach-side wall poster mounted on the outer annex solid timber wall (facing -y)
        ay = -hw - annex_w - 0.055
        ax0, ax1 = -4.22, -3.26
        az0, az1 = 1.12, 2.40
        aframe = box(f"ep2_shop_poster_frame_{idx}_annex", area, ax0 - 0.04, ax1 + 0.04,
                     ay - 0.022, ay + 0.006, az0 - 0.04, az1 + 0.04, sm["dark_wood"], edge=0.005)
        aframe.matrix_world = M @ Matrix.Translation(aframe.location)
        _brand_quad_y(area, f"ep2_brand_{poster_key}_b", M, ay - 0.026, ax0, ax1, az0, az1,
                      f"M_ep2_brand_{poster_key}", facing=-1)


def _add_louvered_shutter_leaf(bm_shut, bm_iron, M_leaf, w, h, thickness=0.036, slats=9, paneled_bottom=False):
    """Builds ONE realistic 3D framed Khmer louvered shutter leaf in local frame `M_leaf`:
      - Local +Y runs from hinge (y=0) to free stile (y=w)
      - Local +Z runs from bottom rail (z=0) to top rail (z=h)
      - Local +X faces outward from the shutter face.
    Includes perimeter stiles, top/mid/bottom rails, angled 3D wooden louver slats (or colonial
    raised lower wood panel + upper louvers), and forged dark-iron strap hinges!"""
    import taxi_roadside_details as TRD

    stile_w = 0.052
    rail_h = 0.058

    def bx(c, sz, rot=None):
        R_m = rot.to_matrix().to_4x4() if rot is not None else Matrix.Identity(4)
        mt = M_leaf @ Matrix.Translation(c) @ R_m @ Matrix.Diagonal((*sz, 1.0))
        ret = bmesh.ops.create_cube(bm_shut, size=1.0, matrix=mt)
        edges = list({e for v in ret["verts"] for e in v.link_edges})
        bmesh.ops.bevel(bm_shut, geom=edges, offset=0.003, segments=1, affect="EDGES", clamp_overlap=True)

    # Outer & inner stiles + top & bottom rails
    bx((0.0, stile_w * 0.5, h * 0.5), (thickness, stile_w, h))
    bx((0.0, w - stile_w * 0.5, h * 0.5), (thickness, stile_w, h))
    bx((0.0, w * 0.5, rail_h * 0.5), (thickness, w - stile_w * 2.0 + 0.006, rail_h))
    bx((0.0, w * 0.5, h - rail_h * 0.5), (thickness, w - stile_w * 2.0 + 0.006, rail_h))

    inner_w = max(0.06, w - stile_w * 2.0)
    z_louver_lo = rail_h
    if paneled_bottom:
        z_mid = h * 0.36
        bx((0.0, w * 0.5, z_mid), (thickness, inner_w + 0.006, 0.044))
        # Recessed mitered lower panel
        bx((0.0, w * 0.5, (rail_h + z_mid - 0.022) * 0.5), (thickness * 0.48, inner_w, z_mid - rail_h - 0.020))
        bx((thickness * 0.28, w * 0.5, (rail_h + z_mid - 0.022) * 0.5),
           (0.008, inner_w * 0.72, (z_mid - rail_h - 0.022) * 0.68))
        z_louver_lo = z_mid + 0.022
        slats = max(5, int(slats * 0.65))

    # Individual 3D angled wooden louver slats shedding monsoon rain outward!
    span_z = max(0.08, (h - rail_h) - z_louver_lo)
    for k in range(slats):
        sz = z_louver_lo + (k + 0.5) * (span_z / slats)
        bx((0.0, w * 0.5, sz), (thickness * 0.88, inner_w + 0.004, 0.011), rot=Euler((0.0, math.radians(34.0), 0.0)))

    # Forged dark-iron strap hinges on the hinge stile (y near 0)
    for hz in (h * 0.18, h * 0.82):
        mt_h = M_leaf @ Matrix.Translation((thickness * 0.52, 0.062, hz)) @ Matrix.Diagonal((0.007, 0.125, 0.026, 1.0))
        bmesh.ops.create_cube(bm_iron, size=1.0, matrix=mt_h)
        p0 = M_leaf @ Vector((thickness * 0.52, 0.0, hz - 0.024))
        p1 = M_leaf @ Vector((thickness * 0.52, 0.0, hz + 0.024))
        TRD._cyl_bm(bm_iron, p0, p1, 0.007, 0.007, segs=6)


def _add_khmer_shop_window(
    bm_posts, bm_shut, bm_iron, bm_bamboo,
    wall_x, y0, y1, z0, z1, trade,
):
    """Builds a hyper-detailed, 100% physically accurate 3D Cambodian shop window on the rear wall
    at `x = wall_x` (outward faces `-X`, interior faces `+X`) — ZERO shutter/bar clipping!
      - Deep molded timber jambs, overhanging drip lintel cornice, projecting sloped sill + corbels
      - Security grille recessed strictly on the INSIDE (`x = wall_x + 0.015`)
      - 3D louvered shutters mounted strictly on the EXTERIOR face (`x = wall_x - 0.068`) swinging OUTWARD:
          * `incense`:  twin outward-swinging louvered casement shutters + rusted iron grille
          * `coffin`:   twin colonial raised-panel + louvered shutters + wrought-iron diamond grille
          * `offering`: top-hung OUTWARD-propped framed louvered awning shutter (+42° strictly toward -X!)
                        supported by twin notched hardwood stay-props + interior turned wood balusters!
    """
    import taxi_roadside_details as TRD

    w = y1 - y0
    h = z1 - z0
    ym = (y0 + y1) * 0.5
    zm = (z0 + z1) * 0.5

    # 1. Deep recessed mitered window casing (extends cleanly through 10 cm wall + exterior reveal)
    TRD._box_bm(bm_posts, (wall_x - 0.012, ym, z0 - 0.032), (0.175, w + 0.16, 0.064), bevel=0.004)
    # Exterior rain-drip sill ledge + twin wooden corbel brackets beneath sill
    TRD._box_bm(bm_posts, (wall_x - 0.072, ym, z0 - 0.044), (0.115, w + 0.22, 0.038), bevel=0.004)
    for cy in (y0 + 0.10, y1 - 0.10):
        TRD._box_bm(bm_posts, (wall_x - 0.088, cy, z0 - 0.095), (0.065, 0.048, 0.085), bevel=0.003)
    # Overhanging drip lintel header & trim molding
    TRD._box_bm(bm_posts, (wall_x - 0.022, ym, z1 + 0.036), (0.195, w + 0.20, 0.072), bevel=0.005)
    TRD._box_bm(bm_posts, (wall_x - 0.082, ym, z1 + 0.082), (0.115, w + 0.26, 0.034), bevel=0.004)
    # Left & right jambs
    for wy in (y0 - 0.034, y1 + 0.034):
        TRD._box_bm(bm_posts, (wall_x - 0.012, wy, zm), (0.165, 0.068, h + 0.02), bevel=0.004)
    # Interior thin casing architrave so inside view around window frame looks crisp & finished
    TRD._box_bm(bm_posts, (wall_x + 0.062, ym, z1 + 0.038), (0.022, w + 0.20, 0.068), bevel=0.003)
    TRD._box_bm(bm_posts, (wall_x + 0.062, ym, z0 - 0.034), (0.022, w + 0.20, 0.062), bevel=0.003)
    for wy in (y0 - 0.038, y1 + 0.038):
        TRD._box_bm(bm_posts, (wall_x + 0.062, wy, zm), (0.022, 0.068, h + 0.06), bevel=0.003)

    # 2. Security grille recessed strictly on the INSIDE (`x = wall_x + 0.016`, 8.4 cm clear of exterior shutters!)
    x_bar = wall_x + 0.016
    if trade == "offering":
        # Turned hardwood Cambodian balusters + central mortised wooden lock rail
        for k in range(5):
            by = y0 + (k + 1) * (w / 6.0)
            TRD._cyl_bm(bm_posts, (x_bar, by, z0), (x_bar, by, z1), 0.014, 0.014, segs=8)
            for kz in (z0 + h * 0.28, z0 + h * 0.72):
                TRD._torus_bm(bm_posts, (x_bar, by, kz), (0.0, 0.0, 1.0), 0.016, 0.005, n_maj=10, n_min=4)
        TRD._box_bm(bm_posts, (x_bar, ym, zm), (0.024, w, 0.032), bevel=0.003)
    else:
        # Forged rusted iron security bars + horizontal iron lock crossbar
        n_bars = 5
        for k in range(n_bars):
            by = y0 + (k + 1) * (w / (n_bars + 1))
            TRD._cyl_bm(bm_iron, (x_bar, by, z0), (x_bar, by, z1), 0.0085, 0.0085, segs=7)
            if trade == "coffin":
                TRD._box_bm(bm_iron, (x_bar, by, zm), (0.016, 0.042, 0.042), rot=Euler((math.pi * 0.25, 0.0, 0.0)))
        TRD._box_bm(bm_iron, (x_bar, ym, zm), (0.016, w, 0.022))

    # 3. Detailed 3D louvered exterior shutters strictly OUTSIDE (`x_out = wall_x - 0.072`), swinging OUTWARD (-X)!
    x_out = wall_x - 0.072
    if trade == "offering":
        # Traditional Khmer top-hung outward-propped framed louvered awning shutter!
        # Hinged at top edge `(x_out, ym, z1)` — rotating by `+ang` around Y sends `(0,0,-L)` to `(-L*sin, 0, -L*cos)` -> strictly OUTWARD (-X)!
        ang_out = math.radians(42.0)
        M_top = (
            Matrix.Translation((x_out, y0 + 0.01, z1 - 0.005))
            @ Matrix.Rotation(ang_out, 4, "Y")
            @ Matrix.Translation((0.0, 0.0, -(h - 0.01)))
        )
        # Flip local +X outward (-X world) cleanly by rotating 180° about Z around leaf center? Keep exact frame:
        # Local +Y runs y0 -> y1, local +Z runs bottom -> top, local -X faces outward (-X world).
        _add_louvered_shutter_leaf(bm_shut, bm_iron, M_top, w - 0.02, h - 0.01, thickness=0.036, slats=10, paneled_bottom=False)
        # Twin exterior iron pivot hinges along top lintel
        for hy in (y0 + 0.22, y1 - 0.22):
            TRD._cyl_bm(bm_iron, (x_out + 0.01, hy - 0.045, z1 - 0.005), (x_out + 0.01, hy + 0.045, z1 - 0.005), 0.009, 0.009, segs=6)
        # Twin notched hardwood stay-props resting cleanly on the outer sill ledge (strictly outside x < x_out!)
        for py in (y0 + 0.14, y1 - 0.14):
            p_sill = Vector((x_out - 0.025, py, z0 - 0.022))
            p_tip = M_top @ Vector((-0.020, py - (y0 + 0.01), 0.08))
            TRD._cyl_bm(bm_bamboo, p_sill, p_tip, 0.011, 0.010, segs=6)
    else:
        # Twin outward-swinging louvered casement shutters (left leaf hinged at y0, right leaf hinged at y1)
        leaf_w = w * 0.5 - 0.008
        leaf_h = h - 0.012
        open_l, open_r = (math.radians(56.0), math.radians(32.0)) if trade == "coffin" else (math.radians(66.0), math.radians(52.0))
        # Left leaf: closed runs along +Y (y0 -> ym); swinging outward (-X) rotates about Z by `+open_l` -> (-sin, +cos)
        M_left = Matrix.Translation((x_out, y0 + 0.004, z0 + 0.006)) @ Matrix.Rotation(open_l, 4, "Z")
        _add_louvered_shutter_leaf(
            bm_shut, bm_iron, M_left, leaf_w, leaf_h, thickness=0.036, slats=9, paneled_bottom=(trade == "coffin")
        )
        # Right leaf: closed runs along -Y (y1 -> ym); swinging outward (-X) rotates from `pi` by `-open_r` -> (-sin, -cos)
        M_right = Matrix.Translation((x_out, y1 - 0.004, z0 + 0.006)) @ Matrix.Rotation(math.pi - open_r, 4, "Z")
        _add_louvered_shutter_leaf(
            bm_shut, bm_iron, M_right, leaf_w, leaf_h, thickness=0.036, slats=9, paneled_bottom=(trade == "coffin")
        )


def _add_side_shuttered_window(bm_posts, bm_shut, bm_iron, bm_win_glow, wx, wall_y, wz, out_s=1.0, trade="incense"):
    """Detailed framed exterior side-wall louvered window with recessed dark/soft-lit backing,
    interior bars & outward-swung 3D louvered double shutters (replaces flat yellow box!)."""
    import taxi_roadside_details as TRD

    w, h = 0.86, 0.96
    # Exterior casing frame + drip sill & lintel
    TRD._box_bm(bm_posts, (wx, wall_y + out_s * 0.058, wz - h * 0.5 - 0.032), (w + 0.18, 0.085, 0.055), bevel=0.004)
    TRD._box_bm(bm_posts, (wx, wall_y + out_s * 0.062, wz + h * 0.5 + 0.034), (w + 0.20, 0.095, 0.062), bevel=0.004)
    for sx in (-w * 0.5 - 0.032, w * 0.5 + 0.032):
        TRD._box_bm(bm_posts, (wx + sx, wall_y + out_s * 0.052, wz), (0.064, 0.072, h + 0.02), bevel=0.004)
    # Recessed dim warm window backing pane + iron security bars in front of pane
    TRD._box_bm(bm_win_glow, (wx, wall_y + out_s * 0.054, wz), (w - 0.04, 0.016, h - 0.04))
    for k in range(3):
        bx = wx + (-0.22 + k * 0.22)
        TRD._cyl_bm(bm_iron, (bx, wall_y + out_s * 0.074, wz - h * 0.48), (bx, wall_y + out_s * 0.074, wz + h * 0.48), 0.008, 0.008, segs=6)
    TRD._box_bm(bm_iron, (wx, wall_y + out_s * 0.074, wz), (w - 0.02, 0.014, 0.020))

    # Twin outward-opened 3D louvered shutters flanking the frame (resting naturally against exterior wall!)
    leaf_w = w * 0.5 - 0.008
    leaf_h = h - 0.012
    y_out = wall_y + out_s * 0.092
    # Local +Y runs along leaf width -> align with +X (angle -pi/2) or -X (angle +pi/2), swung outward by +out_s!
    open_a = math.radians(132.0 if trade == "coffin" else 142.0)
    M_a = Matrix.Translation((wx - w * 0.5, y_out, wz - leaf_h * 0.5)) @ Matrix.Rotation(-math.pi * 0.5 + out_s * open_a, 4, "Z")
    _add_louvered_shutter_leaf(bm_shut, bm_iron, M_a, leaf_w, leaf_h, thickness=0.032, slats=8, paneled_bottom=(trade == "coffin"))
    M_b = Matrix.Translation((wx + w * 0.5, y_out, wz - leaf_h * 0.5)) @ Matrix.Rotation(math.pi * 0.5 - out_s * (open_a - 0.18), 4, "Z")
    _add_louvered_shutter_leaf(bm_shut, bm_iron, M_b, leaf_w, leaf_h, thickness=0.032, slats=8, paneled_bottom=(trade == "coffin"))


def _build_shop_expansion(area, idx, sp, M, sm):
    """Builds the expanded multi-room Rear Workshop/Workroom AND Covered Side Annex Wing
    in local shop frame `M`, with distinct architectural character & bug-free 3D louvered windows
    for each shop (`vroad_ext_*` so `shop_interiors.strip()` preserves every structural beam!)."""
    import taxi_roadside_details as TRD

    hw = sp["hw"]
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    rx0 = -3.25 - rear_d          # rear exterior wall X (e.g., -7.45 or -7.65)
    rx1 = -3.25                   # shared back wall of main hall
    ay0 = -hw - annex_w           # outer side edge of covered annex wing
    ax0 = -4.55                   # rear wall of covered side annex
    ax1 = 1.55                    # front open edge of side annex aligned with veranda
    trade = sp["trade"]
    is_coffin = trade == "coffin"
    is_incense = trade == "incense"
    is_offering = trade == "offering"

    bm_posts = bmesh.new()
    bm_walls = bmesh.new()
    bm_paint = bmesh.new()
    bm_shut = bmesh.new()
    bm_roof = bmesh.new()
    bm_brick = bmesh.new()
    bm_deck = bmesh.new()
    bm_iron = bmesh.new()
    bm_shade = bmesh.new()
    bm_bulb = bmesh.new()
    bm_bamboo = bmesh.new()
    bm_win_glow = bmesh.new()

    wall_bm = bm_paint if is_coffin else bm_walls

    # Distinct front facade architectural embellishments per shop!
    if is_incense:
        # Aged red-brick lower dado wainscot across front veranda flanks & outer walls (x=0.055)
        flank_w = max(0.75, hw - 0.94)
        for sgn in (-1.0, 1.0):
            fy = sgn * (0.94 + flank_w * 0.5)
            TRD._box_bm(bm_brick, (0.056, fy, 0.62), (0.06, flank_w, 0.88), bevel=0.005)
            TRD._box_bm(bm_posts, (0.068, fy, 1.08), (0.08, flank_w + 0.04, 0.055), bevel=0.004)
    elif is_coffin:
        # Colonial Khmer fluted stucco pilasters & molded cornice trim framing front entrance & corners
        for py in (-hw + 0.06, -0.98, 0.98, hw - 0.06):
            TRD._box_bm(bm_paint, (0.072, py, 1.78), (0.09, 0.18, 3.22), bevel=0.006)
            TRD._box_bm(bm_posts, (0.082, py, 0.34), (0.12, 0.22, 0.32), bevel=0.005)
            TRD._box_bm(bm_posts, (0.082, py, 3.32), (0.12, 0.22, 0.14), bevel=0.005)
        TRD._box_bm(bm_posts, (0.088, 0.0, 2.52), (0.12, 2.20, 0.08), bevel=0.005)
    elif is_offering:
        # Scalloped traditional Khmer carved timber eave valance hanging under front veranda fascia!
        n_scallops = 26
        span_y = hw * 2.16
        step_y = span_y / n_scallops
        for ks in range(n_scallops):
            sy = -span_y * 0.5 + (ks + 0.5) * step_y
            TRD._box_bm(bm_posts, (2.06, sy, 2.34), (0.024, step_y * 0.72, 0.12), bevel=0.004)
            TRD._box_bm(bm_posts, (2.06, sy, 2.26), (0.022, step_y * 0.38, 0.06), bevel=0.003)

    # ---------------- A. REAR ROOM EXTENSION (x in [rx0, rx1], y in [-hw, +hw]) ----------------
    mid_x = (rx0 + rx1) * 0.5
    for px in (rx0, mid_x):
        for py in (-hw, -hw * 0.36, hw * 0.36, hw):
            TRD._box_bm(bm_brick, (px, py, -1.05), (0.30, 0.30, 1.25))
            h_post = 2.75 if px == rx0 else 3.00
            if abs(py) < hw * 0.5:
                TRD._box_bm(bm_posts, (px, py, -0.35), (0.15, 0.15, 1.05))
            else:
                TRD._box_bm(bm_posts, (px, py, h_post * 0.5 - 0.25), (0.15, 0.15, h_post + 0.65))
    for py in (-hw, -hw * 0.36, hw * 0.36, hw):
        TRD._box_bm(bm_posts, (mid_x, py, 0.0625), (rear_d + 0.15, 0.13, 0.14))
    TRD._box_bm(bm_deck, (mid_x, 0.0, 0.14), (rear_d + 0.10, hw * 2.02, 0.09))

    # Rear wall at x = rx0 with recessed bug-free 3D Khmer louvered window (y in [-0.65, +0.65], z in [1.15, 2.05])
    win_y0, win_y1, win_z0, win_z1 = -0.65, 0.65, 1.15, 2.05
    rear_h = 2.72
    TRD._box_bm(wall_bm, (rx0, (-hw + win_y0) * 0.5, 0.18 + rear_h * 0.5), (0.10, win_y0 - (-hw), rear_h))
    TRD._box_bm(wall_bm, (rx0, (win_y1 + hw) * 0.5, 0.18 + rear_h * 0.5), (0.10, hw - win_y1, rear_h))
    TRD._box_bm(wall_bm, (rx0, 0.0, (0.18 + win_z0) * 0.5), (0.10, win_y1 - win_y0, win_z0 - 0.18))
    TRD._box_bm(wall_bm, (rx0, 0.0, (win_z1 + 0.18 + rear_h) * 0.5), (0.10, win_y1 - win_y0, (0.18 + rear_h) - win_z1))
    _add_khmer_shop_window(bm_posts, bm_shut, bm_iron, bm_bamboo, rx0, win_y0, win_y1, win_z0, win_z1, trade)

    # Side walls of rear room (y = -hw and y = +hw)
    for sy in (-hw, hw):
        TRD._box_bm(wall_bm, (mid_x, sy, 0.18 + 2.86 * 0.5), (rear_d + 0.04, 0.10, 2.86))
        for rz in (0.98, 2.34):
            TRD._box_bm(bm_posts, (mid_x, sy + (0.065 if sy > 0 else -0.065), rz), (rear_d + 0.06, 0.04, 0.07))
    # Detailed framed exterior louvered side windows on Main Hall + Rear Room `+hw` exterior flank (ZERO flat yellow boxes!)
    _add_side_shuttered_window(bm_posts, bm_shut, bm_iron, bm_win_glow, -2.42, hw, 1.72, out_s=1.0, trade=trade)
    _add_side_shuttered_window(bm_posts, bm_shut, bm_iron, bm_win_glow, mid_x - 0.25, hw, 1.72, out_s=1.0, trade=trade)

    # Internal wooden half-partition screen dividing Rear Room into workshop zone + back storage alcove!
    part_x = -3.25 - rear_d * 0.50
    part_y0 = 1.05
    TRD._box_bm(bm_walls, (part_x, (part_y0 + hw) * 0.5, 0.18 + 2.30 * 0.5), (0.08, hw - part_y0, 2.30))
    TRD._box_bm(bm_posts, (part_x, part_y0, 0.18 + 2.45 * 0.5), (0.11, 0.10, 2.45))
    # Overhead doorway header & exposed cross-beam across the rear room
    TRD._box_bm(bm_posts, (part_x, 0.0, 2.70), (0.12, hw * 2.02, 0.13))
    TRD._box_bm(bm_posts, (rx0, 0.0, 2.72), (0.12, hw * 2.12, 0.13))

    # Stepped-down Rear Room roof + rafters + purlins + rear rain gutter
    z_top_r, z_eave_r = 3.24, 2.62
    for k in range(7):
        ry = -hw * 1.04 + k * (hw * 2.08 / 6.0)
        TRD._cyl_bm(bm_posts, (rx1 + 0.05, ry, z_top_r - 0.08), (rx0 - 0.42, ry, z_eave_r - 0.08), 0.042, 0.042, segs=4)
    for t in (0.18, 0.52, 0.86):
        px = rx1 + (rx0 - 0.42 - rx1) * t
        pz = z_top_r + (z_eave_r - z_top_r) * t - 0.04
        TRD._box_bm(bm_posts, (px, 0.0, pz), (0.055, hw * 2.14, 0.06))
    TRD._corrugated_sheet_bm(bm_roof, rx0 - 0.45, rx1 + 0.12, -hw * 1.08, hw * 1.08, z_eave_r, z_top_r, waves=26, amp=0.020)
    TRD._box_bm(bm_posts, (rx0 - 0.44, 0.0, z_eave_r - 0.06), (0.04, hw * 2.18, 0.15))
    TRD._cyl_bm(bm_iron, (rx0 - 0.50, -hw * 1.08, z_eave_r - 0.10), (rx0 - 0.50, hw * 1.08, z_eave_r - 0.10), 0.048, 0.048, segs=8, cap=False)

    # Hanging enamel pendant lamp illuminating Rear Room
    TRD._add_pendant_lamp(bm_iron, bm_shade, bm_bulb, (part_x + 0.15, -0.35, 2.95), drop=0.52)

    # ---------------- B. COVERED SIDE ANNEX WING (x in [ax0, ax1], y in [ay0, -hw]) ----------------
    ax_mid = (ax0 + ax1) * 0.5
    ay_mid = (ay0 - hw) * 0.5
    # Brick piers & timber posts along outer edge y = ay0
    for px in (ax0, -2.55, -0.45, ax1):
        TRD._box_bm(bm_brick, (px, ay0, -1.05), (0.28, 0.28, 1.25))
        TRD._box_bm(bm_posts, (px, ay0, 2.38 * 0.5 - 0.25), (0.14, 0.14, 2.38 + 0.65))
        # Diagonal knee brace from outer post up to roof rafter
        TRD._box_bm(bm_posts, (px, ay0 + 0.28, 2.12), (0.075, 0.56, 0.08), rot=Euler((math.radians(-38), 0, 0)))
    # Cross-bracing struts under front annex stilts
    TRD._cyl_bm(bm_posts, (ax1, -hw, 0.10), (ax1, ay0, -0.72), 0.04, 0.04, segs=6)
    TRD._cyl_bm(bm_posts, (ax1, -hw, -0.72), (ax1, ay0, 0.10), 0.04, 0.04, segs=6)
    # Longitudinal girders & flush plank floor (matching ZI = 0.185)
    for py in (ay0, ay_mid):
        TRD._box_bm(bm_posts, (ax_mid, py, 0.0625), (ax1 - ax0 + 0.15, 0.12, 0.13))
    TRD._box_bm(bm_deck, (ax_mid, ay_mid, 0.14), (ax1 - ax0 + 0.12, annex_w + 0.12, 0.09))

    # Full back wall of side annex at x = ax0 (solidly enclosing rear of annex!)
    TRD._box_bm(wall_bm, (ax0, ay_mid, 0.18 + 2.42 * 0.5), (0.10, annex_w + 0.04, 2.42))
    # Solid rear half of outer annex wall (x in [ax0, -2.55]) to hold the framed approach-side Episode 1 poster!
    TRD._box_bm(wall_bm, ((ax0 - 2.55) * 0.5, ay0, 0.18 + 2.28 * 0.5), (-2.55 - ax0, 0.10, 2.28))
    # Open waist-high slatted timber balustrade along the front half of outer annex edge (x in [-2.55, ax1])
    TRD._box_bm(bm_posts, ((-2.55 + ax1) * 0.5, ay0, 1.02), (ax1 - (-2.55), 0.08, 0.07))
    TRD._box_bm(bm_posts, ((-2.55 + ax1) * 0.5, ay0, 0.30), (ax1 - (-2.55), 0.07, 0.06))
    n_bal = 16
    for kb in range(n_bal):
        bx = -2.42 + kb * ((ax1 - (-2.42)) / max(1, n_bal - 1))
        TRD._box_bm(bm_posts, (bx, ay0, 0.66), (0.042, 0.032, 0.68))
    # Front waist-high half-rail on outer bay of annex (leaving wide 1.45 m walkable opening from main veranda!)
    TRD._box_bm(bm_posts, (ax1, ay0 + 0.58, 1.02), (0.08, 1.15, 0.07))
    TRD._box_bm(bm_posts, (ax1, ay0 + 0.58, 0.30), (0.07, 1.15, 0.06))
    for kb in range(5):
        by = ay0 + 0.14 + kb * 0.22
        TRD._box_bm(bm_posts, (ax1, by, 0.66), (0.032, 0.042, 0.68))

    # Skillion tin/tile roof sloping down from main wall (-hw, z=2.92) to outer annex eave (ay0-0.36, z=2.24)
    z_in_a, z_out_a = 2.94, 2.24
    TRD._box_bm(bm_posts, (ax_mid, ay0, 2.34), (ax1 - ax0 + 0.30, 0.12, 0.13))
    for k in range(8):
        rx = ax0 - 0.15 + k * ((ax1 - ax0 + 0.35) / 7.0)
        TRD._cyl_bm(bm_posts, (rx, -hw + 0.05, z_in_a - 0.07), (rx, ay0 - 0.32, z_out_a - 0.07), 0.038, 0.038, segs=4)
    TRD._corrugated_canopy_y_bm(bm_roof, ax0 - 0.22, ax1 + 0.28, ay0 - 0.36, -hw + 0.10, z_out_a, z_in_a,
                                waves=22, amp=0.018, thick=0.004)
    TRD._box_bm(bm_posts, (ax_mid, ay0 - 0.35, z_out_a - 0.05), (ax1 - ax0 + 0.52, 0.04, 0.14))
    TRD._cyl_bm(bm_iron, (ax0 - 0.22, ay0 - 0.42, z_out_a - 0.08), (ax1 + 0.28, ay0 - 0.42, z_out_a - 0.08), 0.044, 0.044, segs=8, cap=False)

    # Hanging enamel pendant lamp illuminating Side Annex
    TRD._add_pendant_lamp(bm_iron, bm_shade, bm_bulb, (-1.60, ay_mid, 2.58), drop=0.40)

    # Emit grouped meshes cleanly as `vroad_ext_*` (never touched by `shop_interiors.strip()`)
    parts = [
        ("posts", bm_posts, sm["dark_wood"], False),
        ("walls", bm_walls, sm["planks"], False),
        ("plaster", bm_paint, sm["plaster"], False),
        ("shutters", bm_shut, sm["shutter"], False),
        ("roof", bm_roof, sm["clay_tile"] if is_coffin else sm["tin"], not is_coffin),
        ("brick", bm_brick, sm["brick"], False),
        ("deck", bm_deck, sm["deck"], False),
        ("iron", bm_iron, sm["iron"], True),
        ("shade", bm_shade, sm["enamel_green"], True),
        ("bulb", bm_bulb, sm["bulb"], True),
        ("bamboo", bm_bamboo, sm["bamboo"], True),
        ("win_glow", bm_win_glow, sm["win_glow"], False),
    ]
    uv_parts = {"posts", "walls", "plaster", "shutters", "roof", "brick", "deck", "iron", "shade", "bamboo"}
    for suffix, bm_d, mt, sm_flag in parts:
        TRD._bm_obj(
            f"vroad_ext_{idx}_{suffix}", bm_d, mt, area,
            world_uvs_fn=world_uvs if suffix in uv_parts else None,
            smooth=sm_flag,
            M_world=M,
        )


def build(area, sm, height, fill):
    """Builds and furnishes the 3 expanded Khmer ritual/funeral shops (Incense, Coffin, Offerings).
    Returns `drops` (overhead power service drop points)."""
    import ep2_shop_dressers as ESD
    import shop_interiors as SI
    import taxi_roadside_details as TRD

    ESD.register()
    props, ph_props = TRD.shop_props(TRD.full_gltf_group, TRD.import_glb)
    p_verts, p_faces, p_uvs = [], [], []
    drops = []

    for idx, sp in enumerate(SHOPS):
        before = set(bpy.data.objects)
        M = matrix(sp, fill)
        shop_sm = _shop_style_mats(sp["trade"], sm)

        def ground_z(lx, ly, M=M):
            w = M @ Vector((lx, ly, 0.0))
            return height(w.x, w.y) - M.translation.z

        spec = dict(sp, village=True, ground_z=ground_z)
        drops.append(TRD._build_detailed_shop(area, M, shop_sm, props, ph_props, p_verts, p_faces, p_uvs, spec, idx))
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.name.startswith("taxi_road_anchor_"):
                bpy.data.objects.remove(o, do_unlink=True)
        _rename_since(before, "taxi_road_", "vroad_")
        _build_shop_expansion(area, idx, sp, M, shop_sm)
        _add_branded_signage(area, idx, sp, M, shop_sm)

    if p_verts:
        TRD._mesh_uv("vroad_khmer_posters", p_verts, p_faces, p_uvs, sm["posters"], area, smooth=True)

    # Wire real practical warm flame/lamp markers from shop_interiors & ep2_shop_dressers!
    def add_shop_light(name, world_pt, watts, colour):
        intensity = max(0.85, min(2.4, watts * 0.95))
        radius = 5.6 if watts < 1.6 else 7.0
        empty(f"light_flame_{name}", area, tuple(world_pt), radius=radius, intensity=intensity)

    SI.dress(area, [(idx, sp, matrix(sp, fill)) for idx, sp in enumerate(SHOPS)], sm, add_shop_light)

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


# Solid furniture footprints per trade (all central/side archways stay wide open to walk through!)
_INTERIOR_SOLIDS = {
    "incense": [
        # Main hall apothecary cabinet + south shelf flanking rear archway [-0.82, +0.82] + counter
        ("shelf_bl", -3.22, -2.68, -2.68, -1.36, 0.18, 2.15),
        ("shelf_br", -3.22, -2.74, 1.10, 2.88, 0.18, 2.15),
        ("counter", -1.44, -0.80, 1.02, 2.66, 0.18, 1.12),
        # Rear wax-dipping & incense drying room solids
        ("rear_brazier", -7.20, -6.20, -2.90, -1.80, 0.18, 1.15),
        ("rear_dip_rack", -7.18, -6.70, -1.52, -0.52, 0.18, 1.20),
        ("rear_inc_rack", -5.62, -4.68, -1.34, -0.86, 0.18, 1.05),
        ("rear_dry_tbl", -5.92, -4.72, -2.85, -1.98, 0.18, 0.90),
        ("rear_candle_tbl", -7.15, -6.25, 1.35, 2.65, 0.18, 1.10),
        ("rear_crates", -4.70, -3.55, 1.70, 2.95, 0.18, 1.15),
        # Annex giant candles
        ("annex_candles", -4.35, -3.45, -5.55, -3.55, 0.18, 1.45),
    ],
    "coffin": [
        # Main hall shelf + gothic cabinet flanking rear archway [-0.85, +0.85] + 2 bespoke Khmer coffins
        ("shelf_bl", -3.22, -2.74, -2.98, -1.15, 0.18, 2.15),
        ("shelf_br", -3.22, -2.28, 1.34, 2.86, 0.18, 2.15),
        ("coffin_hero_n", -2.02, -1.18, -2.52, -0.42, 0.18, 1.35),
        ("coffin_hero_s", -2.06, -1.24, 0.90, 2.98, 0.18, 1.35),
        ("order_desk", -0.82, -0.26, 1.80, 3.12, 0.18, 1.05),
        # Rear carpentry workshop solids
        ("rear_coffin_wip", -5.95, -4.95, -1.55, 0.55, 0.18, 1.18),
        ("rear_bench", -7.20, -6.20, -2.95, -1.45, 0.18, 1.10),
        ("rear_lids", -7.50, -6.70, 1.35, 3.05, 0.18, 1.95),
        # Annex timber stack
        ("annex_timber", -4.35, -2.65, -5.65, -4.55, 0.18, 1.15),
    ],
    "offering": [
        # Main hall shelf + apothecary cabinet flanking rear archway [-0.82, +0.82] + counter
        ("shelf_bl", -3.22, -2.74, -2.88, -1.10, 0.18, 2.15),
        ("shelf_br", -3.22, -2.68, 1.36, 2.68, 0.18, 2.15),
        ("counter", -1.44, -0.80, 1.02, 2.66, 0.18, 1.12),
        # Rear Baisey-weaving workroom solids
        ("rear_weave_tbl", -6.22, -5.08, -1.16, -0.34, 0.18, 0.85),
        ("rear_robe_shelf", -7.35, -6.75, 1.15, 2.95, 0.18, 2.15),
        ("rear_robe_tbl", -4.76, -4.06, 1.66, 3.02, 0.18, 0.90),
        ("rear_leaf_crates", -7.32, -6.16, -2.62, -2.08, 0.18, 0.85),
        # Annex wet floral jars & trough
        ("annex_jars", -4.35, -3.20, -5.55, -3.65, 0.18, 1.05),
    ],
}


def colliders(area, idx, sp, M):
    hw = sp["hw"]
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    rx0 = -3.25 - rear_d
    ay0 = -hw - annex_w
    ay_b0, ay_b1, _ = sp["back_arch"]
    _, ax_s0, ax_s1, _ = sp["side_arch"]
    step_y, half, deck = -0.35, 0.92, 0.178
    door_half = 1.04
    n = f"hamlet_shop_{idx}"

    # 1. Floors: Main Hall + Rear Room + Covered Side Annex + Front Veranda + Ditch Bridge
    _local_box(area, f"{n}_in_floor", M, rx0 - 0.12, 0.16, -hw - 0.1, hw + 0.1, -0.7, deck + 0.008)
    _local_box(area, f"{n}_annex_floor", M, -4.65, 1.65, ay0 - 0.1, -hw + 0.12, -0.7, deck + 0.008)
    _local_box(area, f"{n}_deck", M, 0.12, 1.96, -hw, hw, -0.7, deck)
    _local_box(area, f"{n}_bridge", M, 2.5, 4.02, step_y - half, step_y + half, -0.9, -0.249)

    # 2. Main Hall Front Walls (wide doorway [-0.94, +0.94]) & Veranda Perimeter (+hw solid, -hw OPEN to annex!)
    _local_box(area, f"{n}_in_fl", M, -0.08, 0.14, -hw - 0.14, -door_half, -0.7, 3.7)
    _local_box(area, f"{n}_in_fr", M, -0.08, 0.14, door_half, hw + 0.14, -0.7, 3.7)
    _local_box(area, f"{n}_side_r", M, 0.10, 1.98, hw, hw + 0.14, deck - 0.05, 2.5)
    _local_box(area, f"{n}_front_a", M, 1.96, 2.10, -hw - 0.14, step_y - half, -0.7, 1.3)
    _local_box(area, f"{n}_front_b", M, 1.96, 2.10, step_y + half, hw + 0.14, -0.7, 1.3)

    # 3. Dividing Wall between Main Hall and Rear Room (split cleanly around `back_arch`!)
    _local_box(area, f"{n}_back_l", M, -3.38, -3.14, -hw - 0.14, ay_b0, -0.7, 3.7)
    _local_box(area, f"{n}_back_r", M, -3.38, -3.14, ay_b1, hw + 0.14, -0.7, 3.7)

    # 4. Side Wall between Main Hall and Side Annex (split cleanly around `side_arch`!)
    _local_box(area, f"{n}_in_l_back", M, -3.35, ax_s0, -hw - 0.12, -hw + 0.08, -0.7, 3.7)
    _local_box(area, f"{n}_in_l_front", M, ax_s1, 0.10, -hw - 0.12, -hw + 0.08, -0.7, 3.7)
    # Main Hall +hw exterior wall (continuous through Main Hall + Rear Room)
    _local_box(area, f"{n}_in_r", M, rx0 - 0.14, 0.14, hw - 0.06, hw + 0.14, -0.7, 3.7)

    # 5. Rear Room Outer Walls & Internal Half-Partition Screen
    _local_box(area, f"{n}_rear_back", M, rx0 - 0.14, rx0 + 0.10, -hw - 0.14, hw + 0.14, -0.7, 3.4)
    _local_box(area, f"{n}_rear_l", M, rx0 - 0.14, -3.22, -hw - 0.14, -hw + 0.08, -0.7, 3.4)
    part_x = -3.25 - rear_d * 0.50
    _local_box(area, f"{n}_rear_part", M, part_x - 0.08, part_x + 0.08, 1.02, hw, 0.18, 2.6)

    # 6. Covered Side Annex Perimeter Walls & Outer Balustrade
    _local_box(area, f"{n}_annex_back", M, -4.65, -4.45, ay0 - 0.14, -hw + 0.06, -0.7, 3.0)
    _local_box(area, f"{n}_annex_outer", M, -4.65, 1.65, ay0 - 0.14, ay0 + 0.08, -0.7, 2.6)
    _local_box(area, f"{n}_annex_front", M, 1.50, 1.66, ay0 - 0.10, ay0 + 1.18, -0.7, 1.3)

    # 7. Interior Furniture Colliders (slightly inset by 0.08 m so aisles feel generous and never snag Sora!)
    for sid, x0, x1, y0, y1, z0, z1 in _INTERIOR_SOLIDS.get(sp["trade"], ()):
        _local_box(area, f"{n}_furn_{sid}", M, x0 + 0.08, x1 - 0.08, y0 + 0.08, y1 - 0.08, z0, z1)

    def world(lx, ly, lz):
        return tuple(M @ Vector((lx, ly, lz)))

    _ramp(area, f"{n}_steps", world(2.56, step_y, -0.249), world(1.93, step_y, deck), half)
