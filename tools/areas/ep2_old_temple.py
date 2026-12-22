"""Episode 2 · Scene I: Preah Vihear Chas — The Abandoned Forest Temple.

Replaces Ta Saing's shophouse and family house on the west side of the straight road
(x in [-18.4, -5.0], z centered on -0.4, facing east +X toward the road) with a deeply
detailed, weathered, scary ancient Cambodian Khmer temple swallowed by moss, cobwebs,
strangler-fig roots, peeling Preta hungry-ghost wall murals, a carved fanged Kala lintel,
real 3D carved dark-teak double doors draped with Episode 1's torn bloodstained Rahu
yantra cloth (`art-source/textures/shrineYantra/`), hanging Khmer yantra strips on red
ritual cords, a raised inner sanctum with an ancient seated Buddha before Episode 1's
crimson circular yantra mandala, and the brass back-gate key (`interact_caretaker_key`)
hanging on a red sacred thread by the north altar pillar.

Preserves all Story/Scene I interactable IDs:
  - `interact_shop_ledger`   (caretaker's damp temple register on a monk lectern in the nave)
  - `interact_shop_calendar` (tattered Pchum Ben calendar nailed to the south nave column)
  - `interact_family_photo`  (faded consecration photograph in gilt frame on the south altar)
  - `interact_caretaker_key` (old brass back-gate key on red thread on north altar pillar)

A broken ajar rear sanctuary doorway at the north-west corner (`x = -18.0, z = -3.0`)
descends cracked stone steps directly onto the forest footpath `PATH` to the pagoda's back gate.

Authored in ep2_area_road.py coordinates: Blender x = runtime X (east), Blender y = runtime Z
(south), z up.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

from kit import ROOT, box, cloth, collider, cylinder, empty, lathe, library_material, mesh_object, plain, tube, world_uvs

YANTRA_DIR = os.path.join(ROOT, "art-source", "textures", "shrineYantra")

# Plan constants (shared with ep2_area_road.py)
ZC = -0.4               # temple centerline along runtime Z
FILL = 0.33             # earth pad height
FLOOR = FILL + 0.72     # 1.05 — main nave stone floor
SANCTUM_F = FLOOR + 0.36  # 1.41 — raised inner sanctum floor
X_PORCH = -5.20         # east edge of main plinth / portico columns
X_FRONT = -7.20         # east facade wall with Kala lintel & carved teak doors
X_DIV = -13.60          # nave -> raised sanctum division
X_BACK = -18.00         # west rear sanctuary wall
HW = 4.35               # half-width of nave/sanctum walls (z in [ZC-HW, ZC+HW])
ZN, ZS = ZC - HW, ZC + HW
REAR_DOOR_Z = ZC - 2.60  # -3.00: north-west sanctuary exit onto forest footpath
PAD = (-20.4, -3.2, ZC - 9.2, ZC + 9.2)


# ------------------------------------------------------------------ materials


def _skin_yantra(name, stem, alpha=False):
    """Loads Episode 1's 2K `T_shrine_yantra_*` or `T_shrine_cord_*` PBR maps."""
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not alpha
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def tex(kind, srgb=False):
        node = nt.nodes.new("ShaderNodeTexImage")
        path = os.path.join(YANTRA_DIR, f"{stem}_{kind}.png")
        node.image = bpy.data.images.load(path, check_existing=True)
        if not srgb:
            node.image.colorspace_settings.name = "Non-Color"
        return node

    bc, nm, orm = tex("BC", True), tex("N"), tex("ORM")
    nt.links.new(bc.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        nt.links.new(bc.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    split = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], split.inputs["Color"])
    nt.links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    return mat


def _temple_materials(m_road):
    """Combines Episode 1 shrine photographic PBR, Episode 2 painted temple lacquer & ruin maps,
    and Episode 1's newly committed `shrineYantra` cloth & cord sheets."""
    import pagoda_architecture as PA
    import pagoda_ruin as PR
    import shrine_surfaces as SS

    tm = {}
    painted = PA.painted_materials()
    ruin = PR.ruin_materials()

    # Architectural surfaces
    tm["laterite"] = SS.laterite("ep2_temple_laterite", seed=7714, size=1024, tile=0.7, moss=0.82)
    tm["sandstone"] = SS.sandstone("ep2_temple_sandstone", seed=7720, size=1024, tile=0.65)
    tm["limewash"] = SS.limewash_brick("ep2_temple_limewash", seed=7718, size=1024, tile=0.95)
    tm["brick"] = SS.old_brick("ep2_temple_brick", seed=7719, size=1024, tile=1.0)
    tm["soot_teak"] = SS.soot_teak("ep2_temple_soot_teak", seed=7717, size=1024, tile=0.6)
    tm["red_lacquer"] = SS.red_lacquer_teak()
    tm["gilt"] = SS.gilt("ep2_temple_gilt", seed=7713, size=1024, tile=0.22)
    tm["column"] = painted["column"]
    tm["carved"] = painted["carved"]
    tm["ceiling"] = painted["ceiling"]
    tm["soot_plaster"] = painted["soot"]
    tm["mould_grey"] = ruin["mould_grey"]
    tm["mould_ochre"] = ruin["mould_ochre"]
    tm["burnt"] = ruin["burnt"]
    tm["statue"] = ruin["statue"]
    tm["saffron"] = ruin["saffron"]
    tm["white_cloth"] = ruin["white_cloth"]
    tm["red_cloth"] = SS.cotton("ep2_temple_altar_red", (0.34, 0.04, 0.03), seed=7731, size=512, tile=0.35, dirt=0.72)
    tm["tiles"] = library_material("clay_roof_tiles_02", "M_ep2_temple_tiles", tint=(0.34, 0.22, 0.16), tile=1.45)
    tm["floor_slab"] = library_material("concrete_floor_worn_001", "M_ep2_temple_floor", tint=(0.34, 0.34, 0.30), tile=1.8)
    tm["roots"] = library_material("bark_brown_02", "M_ep2_temple_roots", tint=(0.34, 0.32, 0.25), tile=1.1)
    tm["iron"] = m_road["iron"]
    tm["brass"] = m_road["brass"]
    tm["wax"] = SS.beeswax("ep2_temple_wax")
    tm["ash"] = ruin["ash"]
    tm["paper"] = m_road["paper"]
    tm["thread_red"] = m_road["thread_red"]
    tm["incense"] = m_road["incense"]
    tm["yantra"] = _skin_yantra("M_ep2_temple_yantra", "T_shrine_yantra", alpha=True)
    tm["cord"] = _skin_yantra("M_ep2_temple_cord", "T_shrine_cord", alpha=False)
    tm["kala_placeholder"] = plain("M_ep2_brand_temple_kala", (0.28, 0.29, 0.24), rough=0.88)
    tm["mural_placeholder"] = plain("M_ep2_brand_temple_mural", (0.32, 0.25, 0.19), rough=0.88)
    return tm


# ------------------------------------------------------------------ yantra UV & cloth helpers


def _load_sheet():
    with open(os.path.join(YANTRA_DIR, "layout.json"), "r", encoding="utf-8") as fh:
        return json.load(fh)


def _on_sheet(sheet, name, u, v):
    """Maps local `(u across, v down)` to Blender UV inside Episode 1's `T_shrine_yantra` atlas."""
    x0, y0, x1, y1 = sheet[name]
    return x0 + (x1 - x0) * u, 1.0 - (y0 + (y1 - y0) * v)


def _torn(v):
    """Jagged organic rip down the center of Episode 1's Rahu door cloth (`build-shrine-bindings.py`)."""
    return (
        0.5
        + 0.035 * noise.noise(Vector((v * 3.1, 2.0, 0.0)))
        + 0.020 * noise.noise(Vector((v * 11.0, 5.0, 0.0)))
        + 0.007 * noise.noise(Vector((v * 47.0, 9.0, 0.0)))
        + 0.0035 * noise.noise(Vector((v * 170.0, 1.0, 0.0)))
    )


def _hanging_pts(a, b, sag, n=22, wander=0.0):
    a, b = Vector(a), Vector(b)
    seed = Vector((a.x * 7.0, a.y * 5.0, b.z * 9.0))
    pts = []
    for t in np.linspace(0.0, 1.0, n):
        p = a.lerp(b, float(t)) - Vector((0.0, 0.0, 4.0 * sag * float(t) * (1.0 - float(t))))
        if wander:
            p += Vector((
                noise.noise(seed + Vector((float(t) * 3.0, 0.0, 0.0))),
                noise.noise(seed + Vector((0.0, float(t) * 3.0, 4.0))),
                0.0,
            )) * wander * math.sin(float(t) * math.pi)
        pts.append(p)
    return pts


def _add_twisted_cord(batch, cord_m, a, b, sag, r=0.0055, strands=2):
    line = _hanging_pts(a, b, sag, 28, 0.008)
    span = max(0.05, (Vector(b) - Vector(a)).length)
    way = (Vector(b) - Vector(a)).normalized()
    side = way.cross(Vector((0.0, 0.0, 1.0)))
    if side.length < 1e-4:
        side = Vector((1.0, 0.0, 0.0))
    else:
        side.normalize()
    up = side.cross(way).normalized()
    for k in range(strands):
        pts = []
        for i, p in enumerate(line):
            t = i / max(1, len(line) - 1)
            q = k * math.tau / strands + t * span * 20.0
            apart = r * 0.9
            pts.append(p + side * math.cos(q) * apart + up * math.sin(q) * apart)
        batch.tube(cord_m, pts, r, sides=5, tile=4.0 * math.pi * r)
    return line


def _add_yantra_strip(batch, yantra_m, sheet, strip_idx, origin, yaw, length=0.46, wide=0.105, seed=0.0):
    """One vertical Khmer talisman cloth strip (`strip_0..11`) folded over a cord & gently curling."""
    xf = Matrix.Translation(origin) @ Matrix.Rotation(yaw, 4, "Z")

    def at(u, v):
        # Local x runs across strip width, local +y faces reader, local -z hangs down
        x = (u - 0.5) * wide
        if v < 0.06:
            q = (v / 0.06 - 0.5) * math.pi
            return (x, 0.006 * math.sin(q), 0.005 * math.cos(q))
        t = (v - 0.06) / 0.94
        wave = 0.016 * math.sin(t * 4.2 + seed) * t + 0.022 * t * t * math.sin(seed * 2.3)
        twist = 0.35 * t * math.sin(seed * 1.7 + 0.5)
        roll = 0.006 * math.cos(u * math.pi * 2.0 + seed) * t
        return (
            x * math.cos(twist) + 0.012 * t * math.sin(seed * 1.9),
            0.005 + wave + roll + x * math.sin(twist),
            0.004 - length * t,
        )

    batch.grid(yantra_m, at, 4, 12, uv=lambda u, v: _on_sheet(sheet, f"strip_{strip_idx % 12}", u, v), xf=xf)


def _add_pasted_paper(batch, yantra_m, sheet, key, center, normal_xy, wide=0.22, high=0.29, tilt=0.0, seed=0.0):
    """Pasted square Khmer yantra paper (`paper_0..3`) slightly peeling at bottom corners."""
    n = Vector((normal_xy[0], normal_xy[1], 0.0)).normalized()
    # Reader looking along -n sees right = Up x n? Check: if n = (+1, 0, 0) (facing east),
    # reader faces west (-X), reader's right is +Y (south) in Blender!
    # Cross((0,0,1), (1,0,0)) = (0, 1, 0)! Matches!
    right = Vector((0.0, 0.0, 1.0)).cross(n).normalized()
    up = Vector((0.0, 0.0, 1.0))
    c, s = math.cos(tilt), math.sin(tilt)
    c0 = Vector(center)

    def at(u, vg):
        v = 1.0 - vg
        x = (u - 0.5) * wide
        y = (0.5 - v) * high
        rx = x * c - y * s
        ry = x * s + y * c
        curl = 0.016 * max(0.0, v - 0.65) ** 1.5 * (1.0 + 0.6 * math.sin(u * 6.0 + seed))
        ripple = 0.003 * math.sin(u * 9.0 + v * 7.0 + seed)
        return tuple(c0 + right * rx + up * ry + n * (0.006 + curl + ripple))

    batch.grid(yantra_m, at, 6, 8, uv=lambda u, vg: _on_sheet(sheet, key, u, 1.0 - vg))


# ------------------------------------------------------------------ architectural builders


def _ramp(area, name, p0, p1, z0, z1, surface="stone"):
    """Invisible smooth walk ramp between `(x0, y0)` and `(x1, y1)` across `z0..z1`."""
    (x0, y0), (x1, y1) = p0, p1
    o = mesh_object(name, area, [(x0, z0, y0), (x1, z0, y1), (x1, z1, y1), (x0, z1, y0)], [(0, 3, 2, 1)])
    o["surface"] = surface
    o.hide_render = True
    return o


def _quad_z(area, name, z_plane, x0, x1, y0, y1, mat, facing=1):
    """Vertical quad at `z_plane` (Blender y) facing +Y (south, facing=1) or -Y (north, facing=-1)."""
    if facing > 0:
        verts = [(x1, z_plane, y0), (x0, z_plane, y0), (x0, z_plane, y1), (x1, z_plane, y1)]
    else:
        verts = [(x0, z_plane, y0), (x1, z_plane, y0), (x1, z_plane, y1), (x0, z_plane, y1)]
    return mesh_object(name, area, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])


def _build_plinth_and_stairs(area, B, tm, H):
    """Stepped Angkorian laterite & mossy sandstone plinth, front Naga stone stairway,
    sanctum steps, and rear sanctuary steps onto the forest footpath."""
    from shrine_craft import moulding

    # Base plinth core & stepped lotus mouldings
    B.box(tm["laterite"], (X_PORCH - X_BACK + 0.8, 2 * HW + 1.4, FLOOR - FILL + 0.16),
          ((X_PORCH + X_BACK) * 0.5, ZC, (FILL - 0.16 + FLOOR - 0.08) * 0.5),
          chamfer=0.02, tile=0.75, grain=False)
    # Moulded sandstone cornice & lotus waist around the whole temple plinth
    profile = [
        (0.55, 0.00), (0.55, 0.14), (0.42, 0.18), (0.42, 0.34),
        (0.28, 0.40), (0.34, 0.52), (0.20, 0.62), (0.26, 0.72), (0.04, 0.72),
    ]
    moulding(B, tm["sandstone"], profile, X_BACK - 0.12, X_PORCH + 0.12, ZN - 0.12, ZS + 0.12, FILL, tile=0.65)
    # Weathered cracked dark-stone slab floor across portico & nave
    B.box(tm["floor_slab"], (X_PORCH - X_DIV + 0.25, 2 * HW + 0.1, 0.12),
          ((X_PORCH + X_DIV) * 0.5, ZC, FLOOR - 0.06), chamfer=0.01, tile=1.5, grain=False)
    # Raised sanctum stone floor + moulded riser
    B.box(tm["sandstone"], (X_DIV - X_BACK + 0.15, 2 * HW + 0.08, SANCTUM_F - FLOOR),
          ((X_DIV + X_BACK) * 0.5, ZC, (FLOOR + SANCTUM_F) * 0.5), chamfer=0.012, tile=0.8, grain=False)
    B.box(tm["floor_slab"], (X_DIV - X_BACK - 0.1, 2 * HW - 0.1, 0.05),
          ((X_DIV + X_BACK) * 0.5, ZC, SANCTUM_F - 0.025), chamfer=0.008, tile=1.4, grain=False)
    # Two worn sandstone steps up from nave to sanctum (x in [-13.6, -12.95])
    for k, (x0, x1, yt) in enumerate(((-13.28, -12.94, FLOOR + 0.12), (-13.60, -13.28, FLOOR + 0.24))):
        B.box(tm["sandstone"], (x1 - x0, 3.2, yt - FLOOR + 0.04),
              ((x0 + x1) * 0.5, ZC, (FLOOR - 0.04 + yt) * 0.5), chamfer=0.012, tile=0.6, grain=False)

    # Walkable floor colliders
    collider("temple_nave_floor", area, X_DIV, X_PORCH + 0.25, ZN - 0.25, ZS + 0.25, FILL - 0.1, FLOOR, "stone")
    collider("temple_sanctum_floor", area, X_BACK - 0.2, X_DIV, ZN - 0.2, ZS + 0.2, FILL - 0.1, SANCTUM_F, "stone")
    _ramp(area, "col_temple_sanctum_ramp", (-12.88, FLOOR + 0.005), (X_DIV - 0.02, SANCTUM_F + 0.005), ZC - 1.65, ZC + 1.65)

    # Front Stone Stairway descending east (+X) toward the road (x in [-5.15, -3.55])
    st_z0, st_z1 = ZC - 1.28, ZC + 1.28
    g_foot = min(H(-3.55, st_z0), H(-3.55, st_z1), FILL) - 0.02
    n_steps = 4
    for k in range(n_steps):
        t0, t1 = k / n_steps, (k + 1) / n_steps
        x_back = X_PORCH + 0.05 + (1.0 - t1) * 1.48
        x_front = X_PORCH + 0.05 + (1.0 - t0) * 1.48
        yt = g_foot + (FLOOR - g_foot) * t1
        B.box(tm["sandstone"], (x_front - x_back + 0.06, st_z1 - st_z0, yt - g_foot + 0.14),
              ((x_back + x_front) * 0.5, ZC, (g_foot - 0.14 + yt) * 0.5), chamfer=0.015, tile=0.65, grain=False)
    _ramp(area, "col_temple_front_ramp", (-3.52, g_foot + 0.02), (X_PORCH, FLOOR + 0.008), st_z0, st_z1)

    # Sculpted 3D Stone Naga Balustrades flanking the front stairs!
    for s in (-1, 1):
        nz = ZC + s * 1.42
        # Heavy laterite/sandstone side cheek wall under Naga body
        B.box(tm["laterite"], (1.72, 0.34, 0.72), (-4.38, nz, FILL + 0.32), chamfer=0.02, tile=0.65, grain=False)
        # Sinuous sweeping cylindrical Naga body rising from flared hood at foot (-3.62) up to portico (-5.20)
        body_pts = [
            (-5.25, nz, FLOOR + 0.62),
            (-4.85, nz, FLOOR + 0.45),
            (-4.40, nz, FLOOR + 0.24),
            (-3.92, nz, g_foot + 0.42),
            (-3.68, nz, g_foot + 0.68),
            (-3.62, nz, g_foot + 1.15),
        ]
        body_r = [0.12, 0.13, 0.135, 0.145, 0.16, 0.13]
        B.tube(tm["sandstone"], body_pts, body_r, sides=10, tile=0.55, cap_end=True)
        # Sculpted fan-shaped 5-headed Naga hood crest flaring at stair foot!
        hx, hy = -3.60, g_foot + 1.24
        fan_outline = [
            (0.0, -0.34), (0.28, -0.22), (0.44, 0.06), (0.36, 0.36),
            (0.16, 0.56), (0.0, 0.68), (-0.16, 0.56), (-0.36, 0.36),
            (-0.44, 0.06), (-0.28, -0.22),
        ]
        # Fan faces east (+X): rotate local +Z -> +X
        xf_fan = Matrix.Translation((hx, nz, hy)) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Rotation(math.pi / 2, 4, "Z")
        B.extrude(tm["sandstone"], fan_outline, 0.14, xf=xf_fan, tile=0.45, smooth=True)
        # 5 carved cobra heads projecting forward from the hood
        for hi, (dz_h, dy_h, rh) in enumerate((
            (0.0, 0.32, 0.095), (-0.19, 0.20, 0.08), (0.19, 0.20, 0.08),
            (-0.31, 0.02, 0.072), (0.31, 0.02, 0.072),
        )):
            neck = [
                (hx - 0.02, nz + dz_h * 0.6, hy + dy_h - 0.14),
                (hx + 0.08, nz + dz_h, hy + dy_h),
                (hx + 0.16, nz + dz_h * 1.05, hy + dy_h + 0.04),
            ]
            B.tube(tm["sandstone"], neck, [rh * 0.75, rh, rh * 0.55], sides=8, tile=0.35, cap_end=True)
        collider(f"temple_naga_{'n' if s < 0 else 's'}", area, -5.25, -3.45, nz - 0.28, nz + 0.28, g_foot - 0.1, g_foot + 1.9, "stone")

    # Rear Ruined Sanctuary Stone Steps at NW exit (`x in [-19.45, -18.0]`, `z around REAR_DOOR_Z`)
    rz0, rz1 = REAR_DOOR_Z - 0.78, REAR_DOOR_Z + 0.78
    gr = min(H(-19.55, REAR_DOOR_Z), FILL) - 0.02
    for k in range(5):
        t0, t1 = k / 5.0, (k + 1) / 5.0
        xa = X_BACK - 1.45 * (1.0 - t0)
        xb = X_BACK - 1.45 * (1.0 - t1)
        yt = gr + (SANCTUM_F - gr) * t1
        B.box(tm["sandstone"], (xb - xa + 0.05, rz1 - rz0, yt - gr + 0.14),
              ((xa + xb) * 0.5, REAR_DOOR_Z, (gr - 0.14 + yt) * 0.5), chamfer=0.015, tile=0.65, grain=False)
    for s in (-1, 1):
        B.box(tm["laterite"], (1.55, 0.24, 0.62), (X_BACK - 0.76, REAR_DOOR_Z + s * 0.88, gr + 0.34),
              chamfer=0.015, tile=0.65, grain=False)
    _ramp(area, "col_temple_rear_ramp", (-19.52, gr + 0.02), (X_BACK + 0.05, SANCTUM_F + 0.008), rz0, rz1)


def _add_khmer_column(B, tm, x, z, y0, height, r_bot=0.21, r_top=0.175):
    """Octagonal black-and-rubbed-gold Khmer temple column with carved sandstone lotus base & capital."""
    # Stepped sandstone lotus base
    B.box(tm["sandstone"], (r_bot * 2.7, r_bot * 2.7, 0.16), (x, z, y0 + 0.08), chamfer=0.015, tile=0.5, grain=False)
    base_prof = [(r_bot * 1.32, 0.0), (r_bot * 1.24, 0.09), (r_bot * 1.02, 0.17), (r_bot * 1.12, 0.24), (r_bot, 0.30)]
    B.lathe(tm["sandstone"], base_prof, xf=Matrix.Translation((x, z, y0 + 0.16)), segments=8, tile=0.45, smooth=False)
    # Tapered octagonal black-lacquer stenciled shaft
    shaft_h = height - 0.74
    B.lathe(tm["column"], [(r_bot, 0.0), (r_top, shaft_h)],
            xf=Matrix.Translation((x, z, y0 + 0.46)), segments=8, tile=0.75, smooth=False)
    # Flared carved Khmer lotus capital (krachak / kbach tiers)
    cap_prof = [
        (r_top, 0.0), (r_top * 1.18, 0.07), (r_top * 1.08, 0.12),
        (r_top * 1.48, 0.22), (r_top * 1.56, 0.28),
    ]
    B.lathe(tm["carved"], cap_prof, xf=Matrix.Translation((x, z, y0 + 0.46 + shaft_h)), segments=8, tile=0.35, smooth=False)


def _build_walls_and_windows(area, B, tm, rng):
    """Thick crumbling brick-and-limewash perimeter walls with exposed red-brick spall patches,
    4 turned-sandstone Khmer baluster windows, front Kala portal, and rear exit doorway."""
    wall_t = 0.42
    wall_top = FLOOR + 3.85

    def masonry_span_x(z_mid, x0, x1, y0, y1, name_tag):
        if x1 - x0 < 0.05 or y1 - y0 < 0.05:
            return
        B.box(tm["limewash"], (x1 - x0, wall_t, y1 - y0),
              ((x0 + x1) * 0.5, z_mid, (y0 + y1) * 0.5), chamfer=0.014, tile=1.05, grain=False)
        # Soot/damp interior dado band along the lower wall
        dado_h = min(1.05, y1 - y0)
        inward = -1.0 if z_mid > ZC else 1.0
        B.box(tm["soot_plaster"], (x1 - x0 - 0.06, 0.03, dado_h),
              ((x0 + x1) * 0.5, z_mid + inward * (wall_t * 0.5 + 0.008), y0 + dado_h * 0.5), tile=0.9, grain=False)
        # Exposed crumbled red-brick patches where old limewash fell off (exterior + interior!)
        if x1 - x0 > 0.7 and y1 - y0 > 0.8:
            for side in (-1, 1):
                if rng.random() < 0.72:
                    pw = float(rng.uniform(0.45, min(1.35, (x1 - x0) * 0.65)))
                    ph = float(rng.uniform(0.45, min(1.25, (y1 - y0) * 0.55)))
                    px = float(rng.uniform(x0 + pw * 0.55, x1 - pw * 0.55))
                    py = float(rng.uniform(y0 + ph * 0.55, y1 - ph * 0.55))
                    B.box(tm["brick"], (pw, 0.032, ph),
                          (px, z_mid + side * (wall_t * 0.5 + 0.006), py), chamfer=0.008, tile=0.75, grain=False)

    # North & South outer walls: carved Khmer baluster windows flanking a wide 1.60 m carved stone
    # chapel archway (`x in [-11.55, -9.95]`) opening into the North Reliquary Chapel & South Scripture Cloister!
    win_xs = ((-8.95, -7.95),)
    arch_x0, arch_x1 = -11.55, -9.95
    arch_top = FLOOR + 2.58
    win_y0, win_y1 = FLOOR + 1.05, FLOOR + 2.55
    for s, z_mid in ((-1, ZN), (1, ZS)):
        tag = "n" if s < 0 else "s"
        # Full-height solid segments flanking the chapel archway & front window
        spans = [(X_BACK, arch_x0), (arch_x1, -8.95), (-7.95, X_FRONT)]
        for xa, xb in spans:
            masonry_span_x(z_mid, xa, xb, FLOOR - 0.04, wall_top, f"wall_{tag}")
        # Wall above the wide carved chapel archway + stepped sandstone portal jambs & lintel
        masonry_span_x(z_mid, arch_x0, arch_x1, arch_top, wall_top, f"wall_{tag}_arch_hi")
        for jx in (arch_x0 - 0.11, arch_x1 + 0.11):
            B.box(tm["sandstone"], (0.22, wall_t + 0.16, arch_top - FLOOR + 0.14),
                  (jx, z_mid, (FLOOR + arch_top + 0.14) * 0.5), chamfer=0.015, tile=0.5, grain=False)
        B.box(tm["sandstone"], (arch_x1 - arch_x0 + 0.48, wall_t + 0.20, 0.22),
              ((arch_x0 + arch_x1) * 0.5, z_mid, arch_top + 0.09), chamfer=0.016, tile=0.5, grain=False)
        B.box(tm["red_lacquer"], (arch_x1 - arch_x0 + 0.12, wall_t + 0.08, 0.14),
              ((arch_x0 + arch_x1) * 0.5, z_mid, arch_top - 0.06), chamfer=0.008, tile=0.45)
        for wa, wb in win_xs:
            # Below sill & above lintel
            masonry_span_x(z_mid, wa, wb, FLOOR - 0.04, win_y0, f"wall_{tag}_lo")
            masonry_span_x(z_mid, wa, wb, win_y1, wall_top, f"wall_{tag}_hi")
            # Carved sandstone window frame, sill, and pointed pediment crest!
            B.box(tm["sandstone"], (wb - wa + 0.34, wall_t + 0.14, 0.14),
                  ((wa + wb) * 0.5, z_mid, win_y0 - 0.05), chamfer=0.014, tile=0.5, grain=False)
            B.box(tm["sandstone"], (wb - wa + 0.38, wall_t + 0.16, 0.18),
                  ((wa + wb) * 0.5, z_mid, win_y1 + 0.07), chamfer=0.016, tile=0.5, grain=False)
            for jx in (wa, wb):
                B.box(tm["sandstone"], (0.14, wall_t + 0.08, win_y1 - win_y0),
                      (jx, z_mid, (win_y0 + win_y1) * 0.5), chamfer=0.01, tile=0.5, grain=False)
            # 5 authentic turned Khmer sandstone balusters
            bal_prof = [
                (0.036, 0.00), (0.042, 0.10), (0.028, 0.22), (0.046, 0.42),
                (0.030, 0.58), (0.050, 0.75), (0.030, 0.92), (0.046, 1.08),
                (0.028, 1.28), (0.042, 1.40), (0.036, 1.50),
            ]
            for bi in range(5):
                bx = wa + 0.16 + bi * (wb - wa - 0.32) / 4.0
                B.lathe(tm["sandstone"], bal_prof, xf=Matrix.Translation((bx, z_mid, win_y0)), segments=10, tile=0.3)
        # Exterior cornice stringcourse along eaves
        B.box(tm["sandstone"], (X_FRONT - X_BACK + 0.5, wall_t + 0.18, 0.16),
              ((X_BACK + X_FRONT) * 0.5, z_mid, wall_top - 0.06), chamfer=0.016, tile=0.6, grain=False)
        # Split wall colliders cleanly around the 1.60 m wide chapel archway so Sora walks straight in!
        collider(f"temple_wall_{tag}_w", area, X_BACK - 0.2, arch_x0 - 0.04, z_mid - wall_t * 0.55, z_mid + wall_t * 0.55,
                 FLOOR - 0.2, wall_top + 0.3, "stone")
        collider(f"temple_wall_{tag}_e", area, arch_x1 + 0.04, X_FRONT + 0.2, z_mid - wall_t * 0.55, z_mid + wall_t * 0.55,
                 FLOOR - 0.2, wall_top + 0.3, "stone")

    # Front East Facade Wall (`x = X_FRONT = -7.20`) with grand central doorway (`z in [ZC-0.88, ZC+0.88]`)
    fd0, fd1 = ZC - 0.88, ZC + 0.88
    fd_top = FLOOR + 2.38
    for za, zb in ((ZN, fd0), (fd1, ZS)):
        B.box(tm["limewash"], (wall_t, zb - za, wall_top - FLOOR + 0.04),
              (X_FRONT, (za + zb) * 0.5, (FLOOR - 0.04 + wall_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
        # Carved sandstone blind-niche Khmer pilaster frame flanking the entrance (instead of flat boxes)
        nc_z = (za + zb) * 0.5
        nx_out = X_FRONT + wall_t * 0.5
        B.box(tm["sandstone"], (0.09, 1.38, 0.14), (nx_out + 0.04, nc_z, FLOOR + 0.72), chamfer=0.014, tile=0.55, grain=False)
        B.box(tm["sandstone"], (0.11, 1.44, 0.16), (nx_out + 0.05, nc_z, FLOOR + 2.36), chamfer=0.016, tile=0.55, grain=False)
        for sz_p in (nc_z - 0.62, nc_z + 0.62):
            B.box(tm["sandstone"], (0.08, 0.14, 1.54), (nx_out + 0.035, sz_p, FLOOR + 1.54), chamfer=0.012, tile=0.5, grain=False)
        B.box(tm["mould_grey"], (0.03, 1.08, 1.48), (nx_out + 0.01, nc_z, FLOOR + 1.54), chamfer=0.006, tile=0.85, grain=False)
    # Wall above front doorway
    B.box(tm["limewash"], (wall_t, fd1 - fd0, wall_top - fd_top),
          (X_FRONT, ZC, (fd_top + wall_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
    # Carved sandstone entrance portal jambs & stepped colonnettes
    for s, jz in ((-1, fd0 - 0.14), (1, fd1 + 0.14)):
        B.box(tm["sandstone"], (wall_t + 0.26, 0.28, fd_top - FLOOR + 0.18),
              (X_FRONT + 0.04, jz, (FLOOR + fd_top + 0.18) * 0.5), chamfer=0.018, tile=0.55, grain=False)
        # Octagonal Khmer door colonnette standing proud on the east face
        col_prof = [(0.11, 0.0), (0.095, 0.18), (0.082, 0.35), (0.082, 1.98), (0.105, 2.18), (0.125, 2.34)]
        B.lathe(tm["sandstone"], col_prof, xf=Matrix.Translation((X_FRONT + 0.28, jz - s * 0.04, FLOOR)), segments=8, tile=0.45)
    # Stepped carved lintel architrave framing our 2K photorealistic Kala relief!
    kala_w, kala_h = 2.66, 1.38
    kala_y0, kala_y1 = fd_top + 0.04, fd_top + 0.04 + kala_h
    B.box(tm["sandstone"], (0.36, kala_w + 0.32, 0.16), (X_FRONT + 0.18, ZC, fd_top + 0.02), chamfer=0.018, tile=0.5, grain=False)
    B.box(tm["sandstone"], (0.40, kala_w + 0.42, 0.20), (X_FRONT + 0.20, ZC, kala_y1 + 0.08), chamfer=0.02, tile=0.5, grain=False)
    for s in (-1, 1):
        B.box(tm["sandstone"], (0.30, 0.16, kala_h + 0.06),
              (X_FRONT + 0.16, ZC + s * (kala_w * 0.5 + 0.08), (kala_y0 + kala_y1) * 0.5), chamfer=0.014, tile=0.5, grain=False)
    B.box(tm["sandstone"], (0.22, kala_w, kala_h), (X_FRONT + 0.14, ZC, (kala_y0 + kala_y1) * 0.5), tile=0.5, grain=False)
    # Crisp un-batched 2K photorealistic Fanged Kala Lintel Relief quad facing east (+X)
    kala_x = X_FRONT + 0.268
    kala_verts = [
        (kala_x, ZC - kala_w * 0.5, kala_y0),
        (kala_x, ZC + kala_w * 0.5, kala_y0),
        (kala_x, ZC + kala_w * 0.5, kala_y1),
        (kala_x, ZC - kala_w * 0.5, kala_y1),
    ]
    mesh_object("ep2_brand_temple_kala", area, kala_verts, [(0, 1, 2, 3)],
                tm["kala_placeholder"], uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])

    # Front wall colliders (leaving wide clear central doorway!)
    collider("temple_front_n", area, X_FRONT - 0.24, X_FRONT + 0.24, ZN, fd0, FLOOR - 0.2, wall_top, "stone")
    collider("temple_front_s", area, X_FRONT - 0.24, X_FRONT + 0.24, fd1, ZS, FLOOR - 0.2, wall_top, "stone")
    collider("temple_front_head", area, X_FRONT - 0.24, X_FRONT + 0.24, fd0, fd1, fd_top, wall_top, "stone")

    # Rear West Sanctuary Wall (`x = X_BACK = -18.00`) with NW exit doorway (`z in [REAR_DOOR_Z-0.75, REAR_DOOR_Z+0.75]`)
    rd0, rd1 = REAR_DOOR_Z - 0.75, REAR_DOOR_Z + 0.75
    rd_top = SANCTUM_F + 2.25
    for za, zb in ((ZN, rd0), (rd1, ZS)):
        B.box(tm["limewash"], (wall_t, zb - za, wall_top - FLOOR + 0.04),
              (X_BACK, (za + zb) * 0.5, (FLOOR - 0.04 + wall_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
    B.box(tm["limewash"], (wall_t, rd1 - rd0, wall_top - rd_top),
          (X_BACK, REAR_DOOR_Z, (rd_top + wall_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
    # Exposed crumbled brickwork on west exterior wall
    B.box(tm["brick"], (0.036, 2.4, 1.55), (X_BACK - wall_t * 0.5 - 0.006, ZC + 1.2, FLOOR + 1.45), chamfer=0.01, tile=0.75, grain=False)
    # Rear doorway stone frame + broken ajar weathered wooden sanctuary door
    for jz in (rd0 - 0.09, rd1 + 0.09):
        B.box(tm["sandstone"], (wall_t + 0.14, 0.18, rd_top - SANCTUM_F + 0.12),
              (X_BACK, jz, (SANCTUM_F + rd_top + 0.12) * 0.5), chamfer=0.012, tile=0.5, grain=False)
    B.box(tm["sandstone"], (wall_t + 0.18, rd1 - rd0 + 0.36, 0.18),
          (X_BACK, REAR_DOOR_Z, rd_top + 0.08), chamfer=0.014, tile=0.5, grain=False)
    # Single crooked broken dark-teak rear door leaf swung wide open inward (+X)
    xf_rd = Matrix.Translation((X_BACK + 0.14, rd1 - 0.04, SANCTUM_F)) @ Matrix.Rotation(math.radians(-68.0), 4, "Z")
    B.box(tm["soot_teak"], (0.06, 1.05, 2.15), (0.0, -0.525, 1.08), xf=xf_rd, chamfer=0.008, tile=0.55)
    B.box(tm["iron"], (0.08, 0.55, 0.05), (0.0, -0.28, 0.48), xf=xf_rd, tile=0.4)
    B.box(tm["iron"], (0.08, 0.55, 0.05), (0.0, -0.28, 1.72), xf=xf_rd, tile=0.4)

    collider("temple_back_n", area, X_BACK - 0.24, X_BACK + 0.24, ZN, rd0, FLOOR - 0.2, wall_top, "stone")
    collider("temple_back_s", area, X_BACK - 0.24, X_BACK + 0.24, rd1, ZS, FLOOR - 0.2, wall_top, "stone")
    collider("temple_back_head", area, X_BACK - 0.24, X_BACK + 0.24, rd0, rd1, rd_top, wall_top, "stone")

    # 4 Large Peeling Scary Preta Hungry-Ghost Temple Wall Murals (crisp 2K WebP swapped in ep2Brands.ts!)
    # Two flanking the inner sanctum (x=-15.55), plus two inside the North & South Side Chapels!
    mural_w, mural_h = 2.24, 1.26
    mural_spots = (
        (0, -10.75, ZN - 3.65 + wall_t * 0.5 + 0.025, FLOOR + 1.26, 1),   # north reliquary chapel wall
        (1, -10.75, ZS + 3.65 - wall_t * 0.5 - 0.025, FLOOR + 1.26, -1),  # south scripture cloister wall
        (2, -15.55, ZN + wall_t * 0.5 + 0.025, SANCTUM_F + 0.92, 1),      # north sanctum wall, facing +Z
        (3, -15.55, ZS - wall_t * 0.5 - 0.025, SANCTUM_F + 0.92, -1),     # south sanctum wall, facing -Z
    )
    for idx, mx, mz, my0, facing in mural_spots:
        # Moulded soot-dark timber border framing each temple mural panel
        t_fr = 0.045
        for fx in (mx - mural_w * 0.5 - 0.04, mx + mural_w * 0.5 + 0.04):
            B.box(tm["soot_teak"], (0.08, t_fr, mural_h + 0.16), (fx, mz - facing * 0.01, my0 + mural_h * 0.5), chamfer=0.008, tile=0.5)
        for fy in (my0 - 0.04, my0 + mural_h + 0.04):
            B.box(tm["soot_teak"], (mural_w + 0.16, t_fr, 0.08), (mx, mz - facing * 0.01, fy), chamfer=0.008, tile=0.5)
        _quad_z(area, f"ep2_brand_temple_mural_{idx}", mz + facing * 0.012,
                mx - mural_w * 0.5, mx + mural_w * 0.5, my0, my0 + mural_h,
                tm["mural_placeholder"], facing=facing)


def _build_carved_doors_and_yantra(area, B, tm, sheet, rng):
    """Real 3D sculpted carved dark-teak double temple doors swung half-ajar inward,
    draped with Episode 1's torn bloodstained Rahu/Kala `doors` yantra cloth, crimson
    circular `wall` mandala behind the Buddha altar, pasted `paper_0..3` talismans,
    and twisted red cords strung with hanging `strip_0..11` Khmer yantra talismans."""
    fd0, fd1 = ZC - 0.88, ZC + 0.88
    door_h = 2.34
    leaf_w = 0.85

    # Two carved teak double door leaves: north leaf (-1) hinged at fd0, south leaf (+1) hinged at fd1.
    # Both swung open inward (-X) so Sora walks cleanly through while seeing the carved doors & torn Rahu cloth!
    for s, hinge_z, swing_deg in ((-1, fd0 + 0.02, 66.0), (1, fd1 - 0.02, -54.0)):
        hinge = Vector((X_FRONT - 0.08, hinge_z, FLOOR + 0.01))
        xf = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(swing_deg), 4, "Z")
        # Local door frame: y runs 0..leaf_w toward center if s < 0, or -leaf_w..0 if s > 0; +x is outer face (east)
        y_lo = 0.0 if s < 0 else -leaf_w
        y_hi = leaf_w if s < 0 else 0.0
        y_mid = (y_lo + y_hi) * 0.5

        # Heavy dark-teak stiles, rails & grooved vertical backing planks
        B.box(tm["soot_teak"], (0.068, leaf_w, door_h), (0.0, y_mid, door_h * 0.5), xf=xf, chamfer=0.008, tile=0.55)
        # Moulded outer frame stiles & cross rails proud on both faces
        for sy in (y_lo + 0.06, y_hi - 0.06):
            B.box(tm["soot_teak"], (0.092, 0.11, door_h), (0.0, sy, door_h * 0.5), xf=xf, chamfer=0.008, tile=0.5)
        for rz in (0.12, 0.82, 1.62, door_h - 0.10):
            B.box(tm["soot_teak"], (0.094, leaf_w - 0.02, 0.11), (0.0, y_mid, rz), xf=xf, chamfer=0.008, tile=0.5)
        # Recessed flaking dark-crimson Khmer lacquer panels + tarnished gilt diamond rosettes
        for pz0, pz1 in ((0.20, 0.74), (0.90, 1.54), (1.70, door_h - 0.18)):
            B.box(tm["red_lacquer"], (0.080, leaf_w - 0.24, pz1 - pz0), (0.004, y_mid, (pz0 + pz1) * 0.5),
                  xf=xf, chamfer=0.006, tile=0.45)
            # Raised carved gilt diamond boss in panel center
            xf_boss = xf @ Matrix.Translation((0.048, y_mid, (pz0 + pz1) * 0.5)) @ Matrix.Rotation(math.pi / 4, 4, "X")
            B.box(tm["gilt"], (0.022, 0.12, 0.12), (0.0, 0.0, 0.0), xf=xf_boss, chamfer=0.005, tile=0.2)
        # Forged iron strap hinges + brass pull ring
        for hz in (0.42, 1.24, 1.98):
            B.box(tm["iron"], (0.105, 0.52, 0.055), (0.0, y_lo + 0.26 if s < 0 else y_hi - 0.26, hz), xf=xf, chamfer=0.004, tile=0.35)
        ring_y = y_hi - 0.12 if s < 0 else y_lo + 0.12
        B.box(tm["iron"], (0.11, 0.07, 0.14), (0.0, ring_y, 1.12), xf=xf, chamfer=0.004, tile=0.3)

        # Episode 1's authentic torn bloodstained Rahu/Kala `doors` yantra cloth nailed onto the outer (+x) face!
        cloth_w = leaf_w * 1.48  # combined width of the full cloth across both closed leaves
        cloth_h = 1.42
        cloth_top = 2.02

        def door_cloth_at(u, vg, side_s=s):
            v = 1.0 - vg
            edge = _torn(v)
            share = edge * u if side_s < 0 else edge + (1.0 - edge) * u
            # Map share in [0..1] across both leaves, with center seam (0.5) at the leaf's meeting edge!
            if side_s < 0:
                ly = leaf_w + (share - 0.5) * cloth_w
            else:
                ly = -leaf_w + (share - 0.5) * cloth_w
            lz = cloth_top - cloth_h * v - 0.012 * abs(math.sin(share * 9.4)) * (1.0 - v) ** 2
            slack = 0.014 * (0.6 + noise.noise(Vector((ly * 6.0, v * 5.0, 1.0)))) * math.sin(min(1.0, v * 1.1) * math.pi)
            folds = 0.006 * math.sin(ly * 32.0 + 2.4 * math.sin(v * 3.0)) * (0.3 + v)
            return (0.054 + slack + folds, ly, lz)

        def door_cloth_uv(u, vg, side_s=s):
            v = 1.0 - vg
            edge = _torn(v)
            share = edge * u if side_s < 0 else edge + (1.0 - edge) * u
            return _on_sheet(sheet, "doors", share, v)

        B.grid(tm["yantra"], door_cloth_at, 14, 38, uv=door_cloth_uv, xf=xf)

    # Massive Episode 1 Crimson Circular Yantra Mandala (`layout.json["wall"]`) hanging behind the Buddha altar!
    mandala_w, mandala_h = 2.75, 2.75
    mandala_top = SANCTUM_F + 3.92
    mandala_x = X_BACK + 0.25

    def mandala_at(u, vg):
        v = 1.0 - vg
        # Reader faces west (-X) toward the rear wall (+X normal): reader's right is +Y (south)!
        ly = ZC + (u - 0.5) * mandala_w
        lz = mandala_top - v * mandala_h - 0.018 * abs(math.sin(u * math.pi * 3.0)) * (1.0 - v) ** 2
        ripple = 0.016 * math.sin(u * 19.0 + v * 4.5) * (0.25 + v) + 0.010 * noise.noise(Vector((u * 5.0, v * 4.0, 2.0)))
        return (mandala_x + 0.02 + ripple, ly, lz)

    B.grid(tm["yantra"], mandala_at, 20, 20, uv=lambda u, vg: _on_sheet(sheet, "wall", u, 1.0 - vg))
    # Dark teak hanging bar & iron suspension rings holding the crimson mandala tapestry
    B.box(tm["soot_teak"], (0.06, mandala_w + 0.24, 0.065), (mandala_x + 0.02, ZC, mandala_top + 0.02), chamfer=0.008, tile=0.5)

    # Pasted Episode 1 Square Khmer Yantra Papers (`paper_0..3`) slapped on the entrance piers & nave columns!
    paper_spots = (
        ("paper_0", (X_FRONT + 0.29, fd0 - 0.42, FLOOR + 1.62), (1, 0), 0.24, 0.32, 0.06, 1.1),
        ("paper_2", (X_FRONT + 0.29, fd0 - 0.46, FLOOR + 1.24), (1, 0), 0.22, 0.29, -0.09, 2.3),
        ("paper_3", (X_FRONT + 0.29, fd1 + 0.42, FLOOR + 1.54), (1, 0), 0.24, 0.32, -0.05, 3.7),
        ("paper_1", (X_FRONT + 0.29, fd1 + 0.45, FLOOR + 1.15), (1, 0), 0.21, 0.28, 0.11, 4.9),
        # Inside nave on the north & south inner columns
        ("paper_1", (-9.10, ZC - 2.05, FLOOR + 1.58), (1, 0), 0.22, 0.29, 0.07, 5.2),
        ("paper_3", (-11.60, ZC - 2.05, FLOOR + 1.68), (1, 0), 0.22, 0.29, -0.08, 6.4),
        ("paper_0", (-11.60, ZC + 2.05, FLOOR + 1.52), (1, 0), 0.22, 0.29, 0.05, 7.6),
        # Beside the rear ruined exit doorway (warning seals)
        ("paper_2", (X_BACK + 0.22, REAR_DOOR_Z + 0.96, SANCTUM_F + 1.48), (1, 0), 0.22, 0.29, -0.07, 8.8),
        ("paper_0", (X_BACK - 0.22, REAR_DOOR_Z - 0.96, SANCTUM_F + 1.52), (-1, 0), 0.22, 0.29, 0.09, 9.5),
    )
    for key, ctr, nrm, w_p, h_p, tilt_p, sd in paper_spots:
        _add_pasted_paper(B, tm["yantra"], sheet, key, ctr, nrm, w_p, h_p, tilt_p, sd)

    # Twisted Red Ritual Binding Cords + Hanging Vertical Khmer Yantra Strips (`strip_0..11`)!
    # 1. Flanking portico cords outside the Kala lintel (keeping the fanged Kala face 100% unobstructed!)
    cord_spans = (
        ((X_FRONT + 0.24, ZC - 3.65, FLOOR + 3.12), (X_FRONT + 0.24, ZC - 1.42, FLOOR + 2.98), 0.16, 4, math.pi / 2),
        ((X_FRONT + 0.24, ZC + 1.42, FLOOR + 2.98), (X_FRONT + 0.24, ZC + 3.65, FLOOR + 3.12), 0.16, 4, math.pi / 2),
        # 2. High portico arch cord above Kala lintel
        ((X_PORCH - 0.35, ZC - 1.45, FLOOR + 3.45), (X_PORCH - 0.35, ZC + 1.45, FLOOR + 3.45), 0.14, 5, math.pi / 2),
        # 3. Across inner nave between the first column pair (dramatic dark-silhouette talismans!)
        ((-9.30, ZC - 2.05, FLOOR + 3.06), (-9.30, ZC + 2.05, FLOOR + 3.06), 0.28, 7, math.pi / 2),
        # 4. Across the sanctum portal arch framing the altar & crimson mandala!
        ((X_DIV, ZC - 2.05, SANCTUM_F + 2.88), (X_DIV, ZC + 2.05, SANCTUM_F + 2.88), 0.24, 7, math.pi / 2),
        # 5. Flanking altar side cords linking north/south sanctum pillars (clear of deity head!)
        ((-15.45, ZC - 2.05, SANCTUM_F + 2.82), (-15.45, ZC - 0.85, SANCTUM_F + 2.75), 0.10, 3, math.pi / 2),
        ((-15.45, ZC + 0.85, SANCTUM_F + 2.75), (-15.45, ZC + 2.05, SANCTUM_F + 2.82), 0.10, 3, math.pi / 2),
    )
    strip_counter = 0
    for a, b, sag, n_strips, strip_yaw in cord_spans:
        line = _add_twisted_cord(B, tm["cord"], a, b, sag, r=0.006, strands=2)
        for j in range(n_strips):
            t = 0.12 + 0.76 * j / max(1, n_strips - 1)
            idx = min(len(line) - 2, int(t * (len(line) - 1)))
            frac = t * (len(line) - 1) - idx
            pos = line[idx].lerp(line[idx + 1], frac)
            yaw_j = strip_yaw + float(rng.uniform(-0.24, 0.24))
            _add_yantra_strip(
                B, tm["yantra"], sheet, strip_counter, pos, yaw_j,
                length=float(rng.uniform(0.38, 0.52)), wide=0.105, seed=strip_counter * 1.73,
            )
            strip_counter += 1

    # Snapped broken red binding cord ends dangling down both sides of the parted entrance doorframe
    for s, jz in ((-1, fd0 + 0.04), (1, fd1 - 0.04)):
        for k, hz in enumerate((FLOOR + 1.98, FLOOR + 1.56, FLOOR + 1.18)):
            p0 = Vector((X_FRONT + 0.22, jz, hz))
            p1 = p0 + Vector((0.06 + 0.03 * (k % 2), -s * 0.08, -float(rng.uniform(0.28, 0.52))))
            _add_twisted_cord(B, tm["cord"], p0, p1, 0.02, r=0.0045, strands=1)


def _build_columns_and_roof(area, B, tm, rng):
    """Portico & interior Khmer octagonal columns, heavy exposed dark-teak roof trusses,
    two-tiered swooping mossy terracotta clay-tile roof (with collapsed rear-north moonlight hole),
    carved kbach pediment, Naga bargeboards, and soaring curved chofa finials!"""
    from shrine_craft import kbach_relief, relief_panel

    wall_top = FLOOR + 3.85

    # Front portico columns (`x = -5.55`) & 2 rows of interior nave/sanctum columns
    portico_cols = [(-5.55, ZC - 3.75), (-5.55, ZC - 1.45), (-5.55, ZC + 1.45), (-5.55, ZC + 3.75)]
    for cx, cz in portico_cols:
        _add_khmer_column(B, tm, cx, cz, FLOOR, 3.82, r_bot=0.22, r_top=0.185)
        collider("temple_portico_col", area, cx - 0.25, cx + 0.25, cz - 0.25, cz + 0.25, FLOOR, wall_top, "stone")

    nave_cols = [
        (-9.30, ZC - 2.05, FLOOR), (-9.30, ZC + 2.05, FLOOR),
        (-11.80, ZC - 2.05, FLOOR), (-11.80, ZC + 2.05, FLOOR),
        (X_DIV, ZC - 2.05, SANCTUM_F), (X_DIV, ZC + 2.05, SANCTUM_F),
        (-15.45, ZC - 2.05, SANCTUM_F), (-15.45, ZC + 2.05, SANCTUM_F),
    ]
    for idx, (cx, cz, fy) in enumerate(nave_cols):
        _add_khmer_column(B, tm, cx, cz, fy, wall_top - fy + 0.12, r_bot=0.20, r_top=0.17)
        collider(f"temple_col_{idx}", area, cx - 0.23, cx + 0.23, cz - 0.23, cz + 0.23, fy, wall_top, "stone")
        # Tattered saffron/white funeral bands tied around select nave columns
        if idx in (0, 3, 5):
            cloth_mat = tm["saffron"] if idx != 3 else tm["white_cloth"]
            B.lathe(cloth_mat, [(0.208, 0.0), (0.214, 0.14), (0.205, 0.28)],
                    xf=Matrix.Translation((cx, cz, fy + 1.25)), segments=12, tile=0.35)

    # Longitudinal architrave beams & massive transverse dark-teak roof trusses
    for sz in (ZC - 2.05, ZC + 2.05):
        B.box(tm["carved"], (X_PORCH - X_BACK + 0.2, 0.28, 0.30),
              ((X_PORCH + X_BACK) * 0.5, sz, wall_top + 0.08), chamfer=0.015, tile=0.7)
    # Sanctum carved red-and-gilt portal arch valance at `x = X_DIV`
    B.box(tm["red_lacquer"], (0.24, 3.80, 0.42), (X_DIV, ZC, wall_top - 0.14), chamfer=0.014, tile=0.55)
    B.box(tm["gilt"], (0.28, 3.84, 0.08), (X_DIV, ZC, wall_top - 0.34), chamfer=0.008, tile=0.25)

    ridge_y = FLOOR + 6.45
    upper_eave_y = FLOOR + 4.25
    lower_eave_y = FLOOR + 3.30
    roof_x0, roof_x1 = X_BACK - 0.85, X_PORCH + 0.75

    # Exposed timber trusses inside nave & sanctum (visible looking up with Sora's lantern!)
    for tx in (-5.55, X_FRONT, -9.30, -11.80, X_DIV, -15.45, X_BACK):
        B.box(tm["soot_teak"], (0.22, 2 * HW + 0.2, 0.24), (tx, ZC, wall_top - 0.02), chamfer=0.012, tile=0.7)
        B.box(tm["soot_teak"], (0.18, 0.20, ridge_y - wall_top - 0.25),
              (tx, ZC, (wall_top + ridge_y - 0.25) * 0.5), chamfer=0.01, tile=0.6)
        for s in (-1, 1):
            B.tube(tm["soot_teak"], [(tx, ZC, ridge_y - 0.24), (tx, ZC + s * 3.15, upper_eave_y - 0.08)], 0.085, sides=6, tile=0.6)
            B.tube(tm["soot_teak"], [(tx, ZC + s * 2.05, wall_top + 0.05), (tx, ZC + s * 5.25, lower_eave_y - 0.08)], 0.075, sides=6, tile=0.6)
    # Ridge pole
    B.box(tm["soot_teak"], (roof_x1 - roof_x0, 0.22, 0.26), ((roof_x0 + roof_x1) * 0.5, ZC, ridge_y - 0.16), chamfer=0.012, tile=0.7)

    # Faded painted blue-and-red Khmer ceiling boards over front nave (broken open in rear-north bay!)
    B.box(tm["ceiling"], (X_FRONT - X_DIV, 4.10, 0.06), ((X_FRONT + X_DIV) * 0.5, ZC, wall_top + 0.12), tile=1.8)
    B.box(tm["ceiling"], (X_DIV - X_BACK, 2.25, 0.06), ((X_DIV + X_BACK) * 0.5, ZC + 0.95, wall_top + 0.12), tile=1.8)

    # Two-tiered swooping overlapping clay-tile roof slopes (ridge runs along X!)
    # Upper steep tier: |z - ZC| from 0.0 to 3.15, y from ridge_y down to upper_eave_y
    # Lower aisle skirt: |z - ZC| from 2.25 to 5.30, y from upper_eave_y - 0.05 down to lower_eave_y
    def roof_slope(x0, x1, s_side, r0, r1, y0, y1, hole_x=None):
        """Swept curved Khmer roof plane with subtle concave swoop & optional collapsed ruin gap."""
        nx = 18
        nv = 10
        segs = [(x0, x1)] if hole_x is None else [(x0, hole_x[0]), (hole_x[1], x1)]
        for xa, xb in segs:
            if xb - xa < 0.2:
                continue
            def fn(u, v, xa_=xa, xb_=xb):
                px = xa_ + (xb_ - xa_) * u
                # Subtle Khmer sag along ridge & concave upward kick at eaves
                r = r0 + (r1 - r0) * v
                py = y0 + (y1 - y0) * (v ** 0.86)
                sag = -0.05 * math.sin(u * math.pi) * (1.0 - v * 0.4)
                return (px, ZC + s_side * r, py + sag)
            def uv_fn(u, v, xa_=xa, xb_=xb):
                return ((xa_ + (xb_ - xa_) * u) / 1.35, v * math.hypot(r1 - r0, y1 - y0) / 1.35)
            # Flip winding for s_side < 0 so normal points upward/outward
            if s_side > 0:
                B.grid(tm["tiles"], fn, nx, nv, uv=uv_fn)
            else:
                B.grid(tm["tiles"], lambda u, v: fn(1.0 - u, v), nx, nv, uv=lambda u, v: uv_fn(1.0 - u, v))
            # Underside dark-wood roof sheathing (skip thin edges)
            B.grid(tm["soot_teak"], lambda u, v, fn_=fn: (fn_(u, v)[0], fn_(u, v)[1], fn_(u, v)[2] - 0.08),
                   max(4, nx // 2), 4)

    # North upper slope has a dramatic decayed collapsed hole (`x in [-16.8, -14.2]`) letting moonlight & roots in!
    roof_slope(roof_x0, roof_x1, -1, 0.0, 3.18, ridge_y, upper_eave_y, hole_x=(-16.8, -14.3))
    roof_slope(roof_x0, roof_x1, 1, 0.0, 3.18, ridge_y, upper_eave_y, hole_x=None)
    # Lower aisle skirts
    roof_slope(roof_x0 + 0.15, roof_x1 - 0.15, -1, 2.25, 5.28, upper_eave_y - 0.02, lower_eave_y, hole_x=(-16.6, -14.8))
    roof_slope(roof_x0 + 0.15, roof_x1 - 0.15, 1, 2.25, 5.28, upper_eave_y - 0.02, lower_eave_y, hole_x=None)

    # Moulded ceramic ridge crest running end-to-end
    B.box(tm["sandstone"], (roof_x1 - roof_x0 + 0.1, 0.24, 0.22),
          ((roof_x0 + roof_x1) * 0.5, ZC, ridge_y + 0.08), chamfer=0.02, tile=0.5, grain=False)

    # Carved Khmer Kbach Pediment Tympanums (East front & West rear) + Swooping Naga Bargeboards + Chofa Horns!
    ped_heights = kbach_relief(180, 100, seed=7791, kind="pediment")
    for end_x, facing in ((roof_x1 - 0.18, 1), (roof_x0 + 0.18, -1)):
        # Solid backing triangle under pediment
        tri_w = 5.95
        tri_h = ridge_y - upper_eave_y + 0.05
        # relief_panel expects local x across, y up, z out of face
        if facing > 0:
            xf_ped = Matrix.Translation((end_x, ZC, upper_eave_y - 0.08)) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
        else:
            xf_ped = Matrix.Translation((end_x, ZC, upper_eave_y - 0.08)) @ Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
        relief_panel(B, tm["gilt"], ped_heights, "tri", tri_w, tri_h, 0.11, xf_ped,
                     nu=48, nv=28, tile=0.45, base=0.02, ground=tm["red_lacquer"], threshold=0.20)
        # Backing wall closing the gable behind the pediment
        B.extrude(tm["soot_teak"], [(-tri_w * 0.5, 0.0), (tri_w * 0.5, 0.0), (0.0, tri_h)], 0.16,
                  xf=xf_ped @ Matrix.Translation((0.0, 0.0, -0.09)), tile=0.6)

        # Sweeping Carved Naga Bargeboards (`dong kdar`) & flame teeth (`bai raka`) down both slopes
        for s in (-1, 1):
            pts = []
            widths = []
            for k in range(14):
                t = k / 13.0
                r = 3.22 * t
                y = ridge_y - (ridge_y - upper_eave_y) * (t ** 0.86) + 0.06
                pts.append((end_x + facing * 0.12, ZC + s * r, y))
                widths.append(0.24 - 0.05 * t)
            # Curved upturned Naga tail hook at eave tip!
            pts.append((end_x + facing * 0.14, ZC + s * 3.44, upper_eave_y + 0.28))
            pts.append((end_x + facing * 0.15, ZC + s * 3.50, upper_eave_y + 0.62))
            widths += [0.18, 0.08]
            B.sweep(tm["carved"], pts, (facing, 0.0, 0.0), widths, 0.11, tile=0.4)
            # Serrated gilt flame teeth along the bargeboard spine
            for k in range(2, 12, 2):
                p = Vector(pts[k])
                B.box(tm["gilt"], (0.06, 0.08, 0.24), (p.x, p.y, p.z + 0.16), chamfer=0.01, tile=0.25)

        # Towering Curved Khmer `Chofa` Sky-Horn Finial crowning both gables!
        chofa_pts = [
            (end_x + facing * 0.04, ZC, ridge_y + 0.02),
            (end_x + facing * 0.18, ZC, ridge_y + 0.42),
            (end_x + facing * 0.34, ZC, ridge_y + 0.88),
            (end_x + facing * 0.44, ZC, ridge_y + 1.38),
            (end_x + facing * 0.38, ZC, ridge_y + 1.78),
            (end_x + facing * 0.26, ZC, ridge_y + 2.02),
        ]
        chofa_w = [0.22, 0.18, 0.14, 0.10, 0.065, 0.022]
        B.sweep(tm["gilt"], chofa_pts, (0.0, 1.0, 0.0), chofa_w, 0.08, tile=0.35, taper_thick=0.025)


def _build_altar_and_interior(area, B, tm, m_road, W, rng):
    """Towering tiered Khmer sanctum altar with ancient seated Buddha, melted wax stalagmites,
    smoking bronze censer, brass candlesticks, flickering oil lamps, fallen roof-tile debris,
    monk lectern with caretaker's ledger, Pchum Ben calendar, consecration photo, and the brass
    back-gate key (`interact_caretaker_key`) hanging on a red sacred thread on the north altar pillar."""
    from shrine_craft import moulding

    # Towering 3-tiered Angkorian sandstone & blackened-lacquer Sanctum Altar (`x in [-17.15, -15.55]`)
    ax0, ax1 = -17.18, -15.55
    az0, az1 = ZC - 1.72, ZC + 1.72
    tier1 = SANCTUM_F + 0.44
    tier2 = SANCTUM_F + 0.84
    tier3 = SANCTUM_F + 1.08

    # Clean stepped bevelled stone & dark laterite base blocks (zero diagonal UV stretching!)
    B.box(tm["laterite"], (ax1 - ax0 + 0.16, az1 - az0 + 0.16, 0.16),
          ((ax0 + ax1) * 0.5, ZC, SANCTUM_F + 0.08), chamfer=0.018, tile=0.85, grain=False)
    B.box(tm["sandstone"], (ax1 - ax0 + 0.04, az1 - az0 + 0.04, 0.18),
          ((ax0 + ax1) * 0.5, ZC, SANCTUM_F + 0.25), chamfer=0.015, tile=0.75, grain=False)
    B.box(tm["sandstone"], (ax1 - ax0 + 0.12, az1 - az0 + 0.12, 0.10),
          ((ax0 + ax1) * 0.5, ZC, tier1 - 0.05), chamfer=0.014, tile=0.75, grain=False)
    # Tier 2 blackened teak pedestal draped in stained crimson altar cloth & tarnished gilt trim
    B.box(tm["soot_teak"], (ax1 - ax0 - 0.36, az1 - az0 - 0.48, tier2 - tier1),
          ((ax0 + ax1) * 0.5 - 0.14, ZC, (tier1 + tier2) * 0.5), chamfer=0.014, tile=0.55)
    B.box(tm["red_cloth"], (0.035, az1 - az0 - 0.56, 0.26), (ax1 - 0.31, ZC, tier2 - 0.13), chamfer=0.006, tile=0.35)
    B.box(tm["gilt"], (0.04, az1 - az0 - 0.52, 0.045), (ax1 - 0.30, ZC, tier2 - 0.02), tile=0.25)
    # Central Khmer carved lotus throne (tier 3)
    B.box(tm["red_lacquer"], (1.04, 1.32, tier3 - tier2), (-16.46, ZC, (tier2 + tier3) * 0.5), chamfer=0.014, tile=0.5)
    B.box(tm["gilt"], (1.10, 1.38, 0.055), (-16.46, ZC, tier3 - 0.028), chamfer=0.01, tile=0.35)
    B.box(tm["sandstone"], (0.94, 1.18, 0.06), (-16.46, ZC, tier3 + 0.03), chamfer=0.012, tile=0.5, grain=False)

    collider("temple_altar", area, ax0 - 0.08, ax1 + 0.08, az0 - 0.08, az1 + 0.08, SANCTUM_F, tier3 + 1.6, "stone")

    # Hero Centerpiece: Monumental real photogrammetry-scanned ancient multi-headed Khmer stone deity
    # (`neakta_guardian.glb`) seated on the lotus throne before Episode 1's crimson circular Yantra Mandala!
    W.put_scan("neakta_guardian", -16.44, ZC, tier3 + 0.055, math.pi / 2, 1.36, "temple_altar_deity")
    # Flanking weathered sandstone reliquary stupa urns & ancient brass vessels on tier 2
    urn_prof = [
        (0.0, 0.0), (0.14, 0.0), (0.16, 0.06), (0.11, 0.14), (0.17, 0.28),
        (0.15, 0.42), (0.09, 0.54), (0.11, 0.60), (0.06, 0.72), (0.02, 0.86), (0.0, 0.92),
    ]
    for sz in (ZC - 1.02, ZC + 1.02):
        B.lathe(tm["sandstone"], urn_prof, xf=Matrix.Translation((-16.32, sz, tier2)), segments=18, tile=0.45)
        W.model("brass_candleholders", -15.92, sz, tier2, 90, name="temple_altar_candles", height=0.24)
        W.model("brass_vase_01", -16.05, sz + (0.28 if sz > ZC else -0.28), tier2, 0, name="temple_altar_vase", height=0.28)
    # Central smoking bronze incense censer on lower tier
    lathe("temple_altar_censer", area,
          [(0.0, 0.0), (0.11, 0.0), (0.15, 0.04), (0.18, 0.14), (0.14, 0.21), (0.16, 0.24), (0.0, 0.19)],
          -15.72, ZC, tier1, tm["brass"], segments=22)
    cylinder("temple_altar_censer_ash", area, -15.72, ZC, tier1 + 0.16, tier1 + 0.21, 0.13, tm["ash"], verts=18)
    for k in range(9):
        a = k * math.tau / 9.0 + 0.3
        r_i = 0.03 + 0.04 * (k % 3)
        tube("temple_altar_incense", area,
             [(-15.72 + r_i * math.cos(a), ZC + r_i * math.sin(a), tier1 + 0.19),
              (-15.72 + r_i * 1.45 * math.cos(a), ZC + r_i * 1.45 * math.sin(a), tier1 + 0.42 + 0.04 * (k % 3))],
             0.0022, tm["incense"], sides=4)

    # Melted beeswax candle stalagmites & tall temple votive candles along altar step
    for cx, cz, cy, ch, cr in (
        (-15.74, ZC - 0.56, tier1, 0.26, 0.018),
        (-15.78, ZC - 0.64, tier1, 0.18, 0.015),
        (-15.69, ZC - 0.48, tier1, 0.11, 0.016),
        (-15.74, ZC + 0.58, tier1, 0.24, 0.017),
        (-15.80, ZC + 0.67, tier1, 0.14, 0.014),
        (-15.68, ZC + 0.49, tier1, 0.09, 0.015),
        (-15.96, ZC - 0.78, tier2, 0.34, 0.022),
        (-15.96, ZC + 0.78, tier2, 0.31, 0.021),
    ):
        cylinder("temple_altar_candle", area, cx, cz, cy, cy + ch, cr, tm["wax"], verts=10)
        cylinder("temple_altar_wax_pool", area, cx, cz, cy, cy + 0.018, cr * 2.2, tm["wax"], verts=12)

    # Flickering altar candle flame glow, real rising incense smoke & flickering candle flames on altar!
    empty("incense_smoke_temple_altar", area, (-15.72, ZC, tier1 + 0.46))
    for ci, (cx, cz, cy, ch) in enumerate((
        (-15.74, ZC - 0.56, tier1, 0.26), (-15.74, ZC + 0.58, tier1, 0.24),
        (-15.96, ZC - 0.78, tier2, 0.34), (-15.96, ZC + 0.78, tier2, 0.31),
    )):
        empty(f"candle_flame_temple_{ci}", area, (cx, cz, cy + ch + 0.015))
    empty("light_flame_temple_altar", area, (-15.52, ZC - 0.55, SANCTUM_F + 1.42), radius=7.5, intensity=2.1)

    # ---- INTERACTABLE 1: `interact_caretaker_key` hanging on red thread from iron hook on north sanctum pillar!
    # Pillar is at (-15.45, ZC - 2.05) with radius ~0.20 -> inner south face is at z = ZC - 1.84, east face at x = -15.25
    kx, kz, ky = -15.22, ZC - 2.02, SANCTUM_F + 1.18

    def build_key():
        tube("caretaker_key_nail", area, [(kx - 0.04, kz, ky + 0.065), (kx + 0.045, kz, ky + 0.070)], 0.0032, tm["iron"], sides=6)
        loop = [(kx + 0.038, kz + 0.032 * math.cos(t), ky + 0.035 + 0.032 * math.sin(t)) for t in np.linspace(0.0, math.tau, 13)]
        tube("caretaker_key_thread", area, loop, 0.0024, tm["thread_red"], sides=5)
        bow = [(kx + 0.042, kz + 0.015 * math.cos(t), ky + 0.0 + 0.015 * math.sin(t)) for t in np.linspace(0.0, math.tau, 13)]
        tube("caretaker_key_bow", area, bow, 0.0032, tm["brass"], sides=6)
        tube("caretaker_key_shank", area, [(kx + 0.042, kz, ky - 0.015), (kx + 0.042, kz, ky - 0.105)], 0.0038, tm["brass"], sides=8)
        box("caretaker_key_bit", area, kx + 0.038, kx + 0.046, kz, kz + 0.018, ky - 0.105, ky - 0.082, tm["brass"])
        box("caretaker_key_tag", area, kx + 0.036, kx + 0.048, kz - 0.036, kz - 0.008, ky - 0.046, ky - 0.002, tm["paper"])
        W.pickup("caretaker_key_pickup", kx + 0.07, kz, ky - 0.02, 0.24, 0.24, 0.30)

    W.usable("caretaker_key", kx + 0.04, kz, ky - 0.02, build_key)

    # ---- INTERACTABLE 2: `interact_family_photo` (faded consecration photo in gilt frame on south altar tier)
    def build_photo():
        p = W.model("fancy_picture_frame_01", -15.86, ZC + 1.38, tier1, 90,
                    name="family_photo_frame", height=0.46, swap={"fancy_picture_frame_01_canvas": m_road["photo"]})
        for c in p.children_recursive:
            if c.type == "MESH" and any(s.material == m_road["photo"] for s in c.material_slots):
                uv = c.data.uv_layers.active.data
                us = [d.uv[0] for d in uv]
                vs = [d.uv[1] for d in uv]
                u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
                for d in uv:
                    d.uv = (
                        0.818 + (d.uv[0] - u0) / max(u1 - u0, 1e-6) * 0.166,
                        0.106 + (d.uv[1] - v0) / max(v1 - v0, 1e-6) * 0.824,
                    )
        W.pickup("family_photo_pickup", -15.80, ZC + 1.38, tier1 + 0.24, 0.28, 0.38, 0.48)

    W.usable("family_photo", -15.82, ZC + 1.38, tier1 + 0.24, build_photo)

    # ---- INTERACTABLE 3: `interact_shop_ledger` (caretaker's damp temple register on carved monk lectern in nave)
    lx, lz, ly_top = -10.55, ZC - 1.55, FLOOR + 0.88
    B.box(tm["soot_teak"], (0.62, 0.88, 0.06), (lx, lz, ly_top - 0.03), chamfer=0.008, tile=0.5)
    B.box(tm["soot_teak"], (0.52, 0.78, 0.04), (lx, lz, FLOOR + 0.24), chamfer=0.006, tile=0.5)
    for dx in (-0.24, 0.24):
        for dz in (-0.36, 0.36):
            B.box(tm["soot_teak"], (0.065, 0.065, ly_top - FLOOR - 0.05),
                  (lx + dx, lz + dz, (FLOOR + ly_top - 0.05) * 0.5), chamfer=0.006, tile=0.5)
    collider("temple_lectern", area, lx - 0.34, lx + 0.34, lz - 0.46, lz + 0.46, FLOOR, ly_top + 0.08, "teak")
    W.usable("shop_ledger", lx, lz, ly_top + 0.05, lambda: W.open_book("shop_ledger_book", Vector((lx, lz, ly_top)), 0.38, m_road))
    empty("light_flame_temple_nave", area, (lx + 0.12, lz + 0.35, FLOOR + 2.35), radius=7.0, intensity=1.55)

    # ---- INTERACTABLE 4: `interact_shop_calendar` (tattered Pchum Ben calendar nailed to south nave column!)
    # Column at (-9.30, ZC + 2.05), east face is at x = -9.11 -> calendar faces east (+X) so layFaceUVs(mesh, 1) works!
    cal_x, cal_z, cal_y = -9.092, ZC + 2.05, FLOOR + 1.24
    cw, chh = 0.32, 0.46

    def build_calendar():
        W.quad_x("shop_calendar_face", cal_x + 0.006, (cal_z - cw * 0.5, cal_y), (cal_z + cw * 0.5, cal_y + chh),
                 m_road["calendar_face"], facing=1)
        box("shop_calendar_backing", area, cal_x, cal_x + 0.005, cal_z - cw * 0.5, cal_z + cw * 0.5, cal_y, cal_y + chh, m_road["paper"])
        tube("shop_calendar_nail", area, [(cal_x - 0.02, cal_z, cal_y + chh + 0.015), (cal_x + 0.022, cal_z, cal_y + chh + 0.018)],
             0.0025, tm["iron"], sides=5)
        tube("shop_calendar_string", area,
             [(cal_x + 0.006, cal_z - 0.06, cal_y + chh), (cal_x + 0.018, cal_z, cal_y + chh + 0.016),
              (cal_x + 0.006, cal_z + 0.06, cal_y + chh)], 0.0014, tm["thread_red"], sides=4)

    W.usable("shop_calendar", cal_x + 0.02, cal_z, cal_y + chh * 0.5, build_calendar)

    # Clean, austere ancient stone flagstone nave floor (messy scattered debris removed for stark solemn horror!)
    # Atmospheric porch & rear sanctum flame lights
    empty("light_flame_temple_porch", area, (-6.15, ZC, FLOOR + 2.55), radius=7.5, intensity=1.75)
    empty("light_flame_temple_rear", area, (X_BACK + 0.15, REAR_DOOR_Z, SANCTUM_F + 2.05), radius=5.6, intensity=1.25)


def _build_side_chapels(area, B, tm, m_road, W, sheet, rng):
    """Expands Preah Vihear Chas into an authentic, eerie, clean Khmer Cruciform Temple (`វិហារចតុមុខ`)
    with TWO fully walkable vaulted architectural side wings opening off the main nave (`x in [-11.55, -9.95]`):
      - North Wing (`បន្ទប់ធាតុ` — Ancestor Reliquary Chapel): sandstone altar bench, antique bronze ash urns,
        sculpted reliquary stupa, hanging Khmer yantra strips, smoking bronze censer & vigil candles.
      - South Wing (`បន្ទប់គម្ពីរ` — Monk's Vestry & Scripture Cloister): antique carved scripture cabinet,
        carved monk reading desk with yellowed palm-leaf scrolls & folded saffron robes, suspended bronze
        temple gong frame, and flickering votive candles."""
    import cobwebs as CW
    import ep2_shop_dressers as ESD
    from shop_goods import Kit, T as T_shop

    cx0, cx1 = -13.20, -8.30
    cx_mid = (cx0 + cx1) * 0.5
    depth = 3.65
    wall_t = 0.36
    chapel_top = FLOOR + 3.18
    ridge_h = FLOOR + 4.75
    webs = CW.Webs()
    K_t = Kit(dict(W.SM))
    ESD._ensure_ep2_mats(K_t)

    for s, tag, z_join in ((-1, "n", ZN), (1, "s", ZS)):
        z_out = z_join + s * depth
        z_lo, z_hi = min(z_join, z_out), max(z_join, z_out)
        z_mid = (z_lo + z_hi) * 0.5

        # Stepped laterite plinth + crisp stone flagstone floor + walkable floor collider
        B.box(tm["laterite"], (cx1 - cx0 + 0.60, depth + 0.45, FLOOR - FILL + 0.14),
              (cx_mid, z_mid, (FILL - 0.14 + FLOOR - 0.06) * 0.5), chamfer=0.018, tile=0.75, grain=False)
        B.box(tm["floor_slab"], (cx1 - cx0 + 0.08, depth + 0.20, 0.12),
              (cx_mid, z_mid, FLOOR - 0.06), chamfer=0.01, tile=1.4, grain=False)
        collider(f"temple_chapel_{tag}_floor", area, cx0 - 0.1, cx1 + 0.1, z_lo - 0.1, z_hi + 0.1, FILL - 0.1, FLOOR, "stone")

        # West & East side walls (with tall turned-sandstone baluster windows on the east road-facing side!)
        B.box(tm["limewash"], (wall_t, depth, chapel_top - FLOOR + 0.04),
              (cx0, z_mid, (FLOOR - 0.04 + chapel_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
        # East chapel wall split around a single carved Khmer baluster window
        wz0, wz1 = z_mid - 0.52, z_mid + 0.52
        wy0, wy1 = FLOOR + 1.05, FLOOR + 2.38
        for za, zb in ((z_lo, wz0), (wz1, z_hi)):
            B.box(tm["limewash"], (wall_t, zb - za, chapel_top - FLOOR + 0.04),
                  (cx1, (za + zb) * 0.5, (FLOOR - 0.04 + chapel_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
        B.box(tm["limewash"], (wall_t, wz1 - wz0, wy0 - FLOOR + 0.04), (cx1, z_mid, (FLOOR - 0.04 + wy0) * 0.5), chamfer=0.01, tile=1.0, grain=False)
        B.box(tm["limewash"], (wall_t, wz1 - wz0, chapel_top - wy1), (cx1, z_mid, (wy1 + chapel_top) * 0.5), chamfer=0.01, tile=1.0, grain=False)
        B.box(tm["sandstone"], (wall_t + 0.14, wz1 - wz0 + 0.28, 0.13), (cx1, z_mid, wy0 - 0.05), chamfer=0.012, tile=0.5, grain=False)
        B.box(tm["sandstone"], (wall_t + 0.16, wz1 - wz0 + 0.34, 0.16), (cx1, z_mid, wy1 + 0.06), chamfer=0.014, tile=0.5, grain=False)
        bal_p = [(0.032, 0.0), (0.040, 0.18), (0.026, 0.42), (0.044, 0.66), (0.026, 0.90), (0.040, 1.14), (0.032, 1.33)]
        for bi in range(4):
            bz = wz0 + 0.16 + bi * (wz1 - wz0 - 0.32) / 3.0
            B.lathe(tm["sandstone"], bal_p, xf=Matrix.Translation((cx1, bz, wy0)), segments=8, tile=0.3)

        # Outer gable end wall (carries the chapel's framed Preta mural inside!) + sandstone cornice
        B.box(tm["limewash"], (cx1 - cx0 + wall_t, wall_t, chapel_top - FLOOR + 0.04),
              (cx_mid, z_out, (FLOOR - 0.04 + chapel_top) * 0.5), chamfer=0.014, tile=1.0, grain=False)
        B.box(tm["sandstone"], (cx1 - cx0 + 0.55, wall_t + 0.16, 0.14),
              (cx_mid, z_out, chapel_top - 0.05), chamfer=0.014, tile=0.55, grain=False)
        # Clean perimeter wall colliders
        collider(f"temple_chapel_{tag}_w", area, cx0 - 0.20, cx0 + 0.20, z_lo, z_hi, FLOOR - 0.2, chapel_top, "stone")
        collider(f"temple_chapel_{tag}_e", area, cx1 - 0.20, cx1 + 0.20, z_lo, z_hi, FLOOR - 0.2, chapel_top, "stone")
        collider(f"temple_chapel_{tag}_out", area, cx0 - 0.20, cx1 + 0.20, z_out - 0.20, z_out + 0.20, FLOOR - 0.2, chapel_top, "stone")

        # Exposed dark-teak ceiling beams + cross-gable clay-tiled Khmer wing roof + Chofa finial!
        for tz in (z_join + s * 1.15, z_join + s * 2.35, z_out):
            B.box(tm["soot_teak"], (cx1 - cx0, 0.18, 0.20), (cx_mid, tz, chapel_top - 0.05), chamfer=0.01, tile=0.6)
        B.box(tm["ceiling"], (cx1 - cx0 - 0.2, depth - 0.2, 0.06), (cx_mid, z_mid, chapel_top + 0.06), tile=1.5)
        eave_x_span = (cx1 - cx0) * 0.5 + 0.72
        z_r0, z_r1 = (z_out - 0.55, z_join + 0.45) if s < 0 else (z_join - 0.45, z_out + 0.55)
        for sx_r in (-1, 1):
            def c_fn(u, v, sx_=sx_r, z0_=z_r0, z1_=z_r1):
                py_z = z0_ + (z1_ - z0_) * u
                px_x = cx_mid + sx_ * eave_x_span * v
                pz_h = ridge_h - (ridge_h - (chapel_top - 0.12)) * (v ** 0.88)
                return (px_x, py_z, pz_h)
            def c_uv(u, v, z0_=z_r0, z1_=z_r1):
                return ((z0_ + (z1_ - z0_) * u) / 1.35, v * 3.5 / 1.35)
            if sx_r < 0:
                B.grid(tm["tiles"], c_fn, 10, 6, uv=c_uv)
            else:
                B.grid(tm["tiles"], lambda u, v, f_=c_fn: f_(1.0 - u, v), 10, 6, uv=lambda u, v, u_=c_uv: u_(1.0 - u, v))
        # Ridge beam + carved dark-teak gable triangle & Chofa sky-horn on outer wing gable!
        B.box(tm["sandstone"], (0.20, abs(z_r1 - z_r0), 0.18), (cx_mid, (z_r0 + z_r1) * 0.5, ridge_h + 0.06), chamfer=0.015, tile=0.5, grain=False)
        xf_cg = Matrix.Translation((cx_mid, z_out + s * 0.20, chapel_top - 0.06)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        B.extrude(tm["soot_teak"], [(-eave_x_span + 0.2, 0.0), (eave_x_span - 0.2, 0.0), (0.0, ridge_h - chapel_top + 0.12)], 0.14, xf=xf_cg, tile=0.6)
        B.sweep(tm["gilt"],
                [(cx_mid, z_out + s * 0.22, ridge_h), (cx_mid, z_out + s * 0.42, ridge_h + 0.55), (cx_mid, z_out + s * 0.52, ridge_h + 1.10)],
                (1.0, 0.0, 0.0), [0.16, 0.10, 0.025], 0.06, tile=0.35, taper_thick=0.02)

        # Hanging Khmer yantra strips draped eerily across each chapel's carved entrance arch!
        line = _add_twisted_cord(B, tm["cord"], (-11.55, z_join + s * 0.24, FLOOR + 2.46), (-9.95, z_join + s * 0.24, FLOOR + 2.46), 0.12, r=0.005, strands=2)
        for j in range(4):
            t_j = 0.16 + 0.68 * j / 3.0
            idx_l = min(len(line) - 2, int(t_j * (len(line) - 1)))
            pos_l = line[idx_l].lerp(line[idx_l + 1], t_j * (len(line) - 1) - idx_l)
            _add_yantra_strip(B, tm["yantra"], sheet, j + (0 if s < 0 else 6), pos_l, 0.0 if s < 0 else math.pi, length=0.40, wide=0.095, seed=j * 2.1 + s)

        # Corner cobwebs in upper chapel ceiling corners
        CW.corner_web(webs, (cx0 + 0.20, z_out - s * 0.20, chapel_top - 0.06), (1, 0, 0), (0, -s, 0), 0.72, rng)
        CW.corner_web(webs, (cx1 - 0.20, z_out - s * 0.20, chapel_top - 0.06), (-1, 0, 0), (0, -s, 0), 0.68, rng)

    # ---- NORTH WING INTERIORS (`បន្ទប់ធាតុ` — Ancestor Reliquary Chapel, z in [ZN - 3.65, ZN]) ----
    nz_alt = ZN - 3.12
    B.box(tm["laterite"], (2.55, 0.72, 0.62), (cx_mid, nz_alt, FLOOR + 0.31), chamfer=0.015, tile=0.65, grain=False)
    B.box(tm["sandstone"], (2.66, 0.80, 0.09), (cx_mid, nz_alt, FLOOR + 0.66), chamfer=0.012, tile=0.55, grain=False)
    collider("temple_chapel_n_altar", area, cx_mid - 1.32, cx_mid + 1.32, nz_alt - 0.42, nz_alt + 0.42, FLOOR, FLOOR + 0.85, "stone")
    ntop = FLOOR + 0.705
    # Antique blackened bronze ancestor ash urns & miniature stone reliquary stupa on the stone altar!
    for ui, (um, ux, uh) in enumerate((("brass_vase_01", cx_mid - 0.88, 0.34), ("brass_pot_01", cx_mid - 0.42, 0.24),
                                       ("brass_vase_02", cx_mid + 0.46, 0.32), ("brass_pot_02", cx_mid + 0.90, 0.22))):
        W.model(um, ux, nz_alt - 0.04, ntop, ui * 55, name=f"temple_n_urn_{ui}", height=uh)
    ESD._bronze_censer_filled(K_t, T_shop(cx_mid, nz_alt + 0.14, ntop), s=0.92)
    empty("incense_smoke_temple_north", area, (cx_mid, nz_alt + 0.14, ntop + 0.30))
    for ci, (ox, ch) in enumerate(((-0.22, 0.17), (0.22, 0.15))):
        ESD._tapered_candle(K_t, T_shop(cx_mid + ox, nz_alt + 0.14, ntop), r=0.012, h=ch, mat_key="pbr_beeswax_dipped")
        empty(f"candle_flame_temple_n_{ci}", area, (cx_mid + ox, nz_alt + 0.14, ntop + ch + 0.014))
    empty("light_flame_temple_north", area, (cx_mid, nz_alt + 0.35, FLOOR + 1.65), radius=5.6, intensity=1.15)

    # ---- SOUTH WING INTERIORS (`បន្ទប់គម្ពីរ` — Monk's Vestry & Scripture Cloister, z in [ZS, ZS + 3.65]) ----
    sz_mid = ZS + 2.30
    # Antique carved dark scripture cabinet against west wall (`x = -12.65`)
    W.model("GothicCabinet_01", cx0 + 0.56, sz_mid, FLOOR, 90, name="temple_s_scripture_cab", height=1.96)
    collider("temple_chapel_s_cab", area, cx0 + 0.2, cx0 + 0.95, sz_mid - 0.65, sz_mid + 0.65, FLOOR, FLOOR + 1.96, "teak")
    # Carved dark-teak monk scripture reading table with open palm-leaf ledger & folded saffron robes
    B.box(tm["soot_teak"], (1.28, 0.68, 0.07), (cx_mid, ZS + 2.88, FLOOR + 0.66), chamfer=0.01, tile=0.5)
    for dx in (-0.54, 0.54):
        for dz in (-0.26, 0.26):
            B.box(tm["soot_teak"], (0.07, 0.07, 0.64), (cx_mid + dx, ZS + 2.88 + dz, FLOOR + 0.32), chamfer=0.006, tile=0.5)
    collider("temple_chapel_s_desk", area, cx_mid - 0.66, cx_mid + 0.66, ZS + 2.52, ZS + 3.24, FLOOR, FLOOR + 0.72, "teak")
    ESD._folded_robe_stack(K_t, T_shop(cx_mid - 0.36, ZS + 2.88, FLOOR + 0.695), mat_key="pbr_robe_saffron", count=3, w=0.28, d=0.24)
    ESD._folded_robe_stack(K_t, T_shop(cx_mid + 0.36, ZS + 2.88, FLOOR + 0.695), mat_key="pbr_robe_maroon", count=2, w=0.26, d=0.22)
    for ci, (ox, ch) in enumerate(((-0.08, 0.16), (0.08, 0.13))):
        ESD._tapered_candle(K_t, T_shop(cx_mid + ox, ZS + 2.82, FLOOR + 0.695), r=0.011, h=ch, mat_key="pbr_beeswax_dipped")
        empty(f"candle_flame_temple_s_{ci}", area, (cx_mid + ox, ZS + 2.82, FLOOR + 0.695 + ch + 0.014))
    # Suspended blackened bronze temple gong hanging in a carved dark-teak frame on the east side!
    gx, gz = cx1 - 0.88, ZS + 2.35
    for dz in (-0.48, 0.48):
        B.box(tm["soot_teak"], (0.09, 0.09, 1.86), (gx, gz + dz, FLOOR + 0.93), chamfer=0.008, tile=0.5)
        B.box(tm["soot_teak"], (0.48, 0.11, 0.10), (gx, gz + dz, FLOOR + 0.05), chamfer=0.008, tile=0.5)
    B.box(tm["soot_teak"], (0.11, 1.24, 0.11), (gx, gz, FLOOR + 1.84), chamfer=0.01, tile=0.5)
    # Sculpted circular hammered-bronze temple gong with central boss
    gong_prof = [(0.0, 0.05), (0.09, 0.048), (0.12, 0.02), (0.34, 0.018), (0.38, 0.04), (0.38, -0.04), (0.34, -0.018), (0.0, -0.02)]
    B.lathe(tm["brass"], gong_prof, xf=Matrix.Translation((gx, gz, FLOOR + 1.18)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), segments=24, tile=0.35)
    for dz in (-0.18, 0.18):
        B.tube(tm["cord"], [(gx, gz + dz, FLOOR + 1.82), (gx, gz + dz, FLOOR + 1.54)], 0.007, sides=5, tile=0.2)
    collider("temple_chapel_s_gong", area, gx - 0.25, gx + 0.25, gz - 0.55, gz + 0.55, FLOOR, FLOOR + 1.9, "teak")
    empty("light_flame_temple_south", area, (cx_mid, ZS + 2.45, FLOOR + 1.65), radius=5.6, intensity=1.15)

    K_t.emit(area, "ep2_temple_chapel_props", Matrix.Identity(4))
    webs.build(area, "ep2_temple_chapel_webs")


def _build_exterior_ruins_roots_and_webs(area, B, tm, m_road, H, rng):
    """Angkorian Sema boundary stones, massive Ta Prohm strangler-fig roots bursting through the
    NW roof & walls, and Episode 1 dusty corner cobwebs (stupas moved to the roadside Stupa Field!)."""
    import cobwebs as CW

    # Four weathered Angkorian `Sema` boundary leaf-stones on stepped laterite pedestals at the temple corners!
    sema_outline = [
        (-0.26, 0.0), (0.26, 0.0), (0.30, 0.42), (0.22, 0.78),
        (0.08, 1.04), (0.0, 1.18), (-0.08, 1.04), (-0.22, 0.78), (-0.30, 0.42),
    ]
    for si, (sx, sz) in enumerate(((-4.75, ZC - 4.15), (-4.75, ZC + 4.15), (-18.65, ZC - 4.85), (-18.65, ZC + 4.85))):
        gy = H(sx, sz) - 0.05
        B.box(tm["laterite"], (0.76, 0.76, 0.28), (sx, sz, gy + 0.14), chamfer=0.02, tile=0.5, grain=False)
        B.box(tm["sandstone"], (0.56, 0.56, 0.18), (sx, sz, gy + 0.36), chamfer=0.015, tile=0.45, grain=False)
        lean_s = 0.08 * (1 if si % 2 else -1)
        xf_sema = (Matrix.Translation((sx, sz, gy + 0.44))
                   @ Matrix.Rotation(math.pi / 2, 4, "Z")
                   @ Matrix.Rotation(math.pi / 2 + lean_s, 4, "X"))
        B.extrude(tm["sandstone"], sema_outline, 0.12, xf=xf_sema, tile=0.45, smooth=True)
        collider(f"temple_sema_{si}", area, sx - 0.4, sx + 0.4, sz - 0.4, sz + 0.4, gy, gy + 1.65, "stone")

    # Massive Ta Prohm Strangler-Fig Roots gripping the crumbling NW roof gap, pouring down the walls & into the earth!
    root_origin = Vector((-15.75, ZN - 0.10, FLOOR + 5.35))
    # Gnarled trunk knot perched on the broken NW roof slope
    B.tube(tm["roots"],
           [root_origin + Vector((0.3, 0.8, 0.4)), root_origin, root_origin + Vector((-0.6, -0.3, 1.8)),
            root_origin + Vector((-1.1, -0.7, 3.2))],
           [0.24, 0.30, 0.22, 0.12], sides=9, tile=0.7, cap_end=True)
    # 12 thick twisting roots pouring down the north facade, into the collapsed sanctum corner & over the west wall
    root_paths = (
        # Cascading down the outer north wall to the earth
        [(-15.6, ZN + 0.1, FLOOR + 5.2), (-15.4, ZN - 0.26, FLOOR + 3.9), (-15.1, ZN - 0.28, FLOOR + 2.4),
         (-14.8, ZN - 0.32, FLOOR + 1.0), (-14.5, ZN - 0.95, FILL + 0.12), (-14.1, ZN - 1.85, FILL - 0.12)],
        [(-15.9, ZN + 0.0, FLOOR + 5.1), (-16.2, ZN - 0.28, FLOOR + 3.6), (-16.5, ZN - 0.26, FLOOR + 1.9),
         (-16.7, ZN - 0.40, FLOOR + 0.7), (-17.0, ZN - 1.15, FILL + 0.05), (-17.4, ZN - 2.05, FILL - 0.15)],
        [(-15.2, ZN + 0.2, FLOOR + 4.9), (-14.4, ZN - 0.24, FLOOR + 3.7), (-13.6, ZN - 0.26, FLOOR + 2.5),
         (-13.1, ZN - 0.28, FLOOR + 1.2), (-12.7, ZN - 0.72, FILL + 0.08), (-12.4, ZN - 1.45, FILL - 0.10)],
        # Snaking INSIDE through the collapsed roof hole down the interior north sanctum wall!
        [(-15.8, ZN + 0.25, FLOOR + 4.8), (-15.9, ZN + 0.26, FLOOR + 3.4), (-16.2, ZN + 0.26, SANCTUM_F + 1.4),
         (-16.5, ZN + 0.32, SANCTUM_F + 0.08), (-16.1, ZN + 0.85, SANCTUM_F + 0.02)],
        [(-15.1, ZN + 0.30, FLOOR + 4.6), (-14.7, ZN + 0.26, FLOOR + 3.1), (-14.3, ZN + 0.26, SANCTUM_F + 1.1),
         (-14.0, ZN + 0.34, SANCTUM_F + 0.06), (-13.7, ZN + 0.75, SANCTUM_F + 0.01)],
        # Gripping the west exterior gable & curling around the broken rear exit doorway!
        [(-16.4, ZN - 0.1, FLOOR + 4.8), (-17.6, ZN - 0.22, FLOOR + 3.9), (X_BACK - 0.28, ZN + 0.45, FLOOR + 3.1),
         (X_BACK - 0.28, REAR_DOOR_Z - 0.88, SANCTUM_F + 2.0), (X_BACK - 0.34, REAR_DOOR_Z - 1.05, FILL + 0.5),
         (X_BACK - 1.15, REAR_DOOR_Z - 1.45, FILL - 0.12)],
        [(-16.8, ZN + 0.1, FLOOR + 4.5), (X_BACK - 0.26, ZN + 1.0, FLOOR + 3.5), (X_BACK - 0.28, REAR_DOOR_Z + 0.82, SANCTUM_F + 2.3),
         (X_BACK - 0.30, REAR_DOOR_Z + 1.15, SANCTUM_F + 0.8), (X_BACK - 0.95, REAR_DOOR_Z + 1.55, FILL - 0.10)],
        # Creeping forward along the north eave onto the north-east front corner
        [(-14.6, ZN - 0.15, FLOOR + 4.1), (-12.2, ZN - 0.26, FLOOR + 3.7), (-10.1, ZN - 0.24, FLOOR + 3.5),
         (-8.2, ZN - 0.26, FLOOR + 3.2), (-7.2, ZN - 0.24, FLOOR + 2.2), (-6.9, ZN - 0.55, FLOOR + 0.6),
         (-6.6, ZN - 1.35, FILL - 0.12)],
    )
    for ri, pts in enumerate(root_paths):
        r0 = 0.095 if ri < 3 else 0.065
        r1 = 0.045 if ri < 3 else 0.032
        radii = [r0 + (r1 - r0) * (k / max(1, len(pts) - 1)) for k in range(len(pts))]
        B.tube(tm["roots"], pts, radii, sides=7, tile=0.55, cap_end=True)

    # Episode 1 Dusty Cobwebs (`cobwebs.Webs`) anchored in rafters, column capitals, doorway corners & sanctum arch!
    webs = CW.Webs()
    wall_top = FLOOR + 3.85
    # Upper doorway corners
    CW.corner_web(webs, (X_FRONT + 0.18, ZC - 0.86, FLOOR + 2.36), (-1, 0, 0), (0, 1, 0), 0.42, rng)
    CW.corner_web(webs, (X_FRONT + 0.18, ZC + 0.86, FLOOR + 2.36), (-1, 0, 0), (0, -1, 0), 0.46, rng)
    # Nave ceiling corners & sanctum corners
    CW.corner_web(webs, (X_FRONT - 0.24, ZN + 0.24, wall_top - 0.05), (-1, 0, 0), (0, 1, 0), 0.78, rng)
    CW.corner_web(webs, (X_FRONT - 0.24, ZS - 0.24, wall_top - 0.05), (-1, 0, 0), (0, -1, 0), 0.72, rng)
    CW.corner_web(webs, (X_BACK + 0.24, ZN + 0.24, wall_top - 0.05), (1, 0, 0), (0, 1, 0), 0.85, rng)
    CW.corner_web(webs, (X_BACK + 0.24, ZS - 0.24, wall_top - 0.05), (1, 0, 0), (0, -1, 0), 0.82, rng)
    # Column-to-beam angle webs down the nave & sanctum arch
    for cx, cz in ((-9.30, ZC - 2.05), (-9.30, ZC + 2.05), (-11.80, ZC - 2.05), (-11.80, ZC + 2.05),
                   (X_DIV, ZC - 2.05), (X_DIV, ZC + 2.05), (-15.45, ZC - 2.05), (-15.45, ZC + 2.05)):
        inward = 1.0 if cz < ZC else -1.0
        CW.angle_web(webs, (cx, cz + inward * 0.18, wall_top - 0.08),
                     (0, inward, 0), (0, 0, -1), float(rng.uniform(0.55, 0.78)), (1, 0, 0), rng)
        CW.angle_web(webs, (cx + 0.18, cz, wall_top - 0.08),
                     (1, 0, 0), (0, 0, -1), float(rng.uniform(0.45, 0.65)), (0, inward, 0), rng)
    webs.build(area, "ep2_temple_webs")


# ------------------------------------------------------------------ entrypoint


def build(ctx):
    """Builds the entire Old Ruined Forest Temple (`Preah Vihear Chas`) into `ep2_area_road.py`'s scene."""
    area = ctx["AREA"]
    m_road = ctx["m"]
    H = ctx["H"]
    W = ctx["W"]
    rng = np.random.default_rng(7701)

    from shrine_craft import Batch

    tm = _temple_materials(m_road)
    sheet = _load_sheet()
    B = Batch("ep2_old_temple")

    _build_plinth_and_stairs(area, B, tm, H)
    _build_walls_and_windows(area, B, tm, rng)
    _build_carved_doors_and_yantra(area, B, tm, sheet, rng)
    _build_columns_and_roof(area, B, tm, rng)
    _build_altar_and_interior(area, B, tm, m_road, W, rng)
    _build_side_chapels(area, B, tm, m_road, W, sheet, rng)
    _build_exterior_ruins_roots_and_webs(area, B, tm, m_road, H, rng)

    objs = B.build(area, prefix="ep2_temple")
    # Ensure the yantra mesh has a predictable name so TempleRoad.ts keeps it unbatched for 2K WebP swap!
    y_obj = objs.get(tm["yantra"])
    if y_obj is not None:
        y_obj.name = "ep2_temple_yantra_mesh"
    print(f"[ep2_old_temple] built Preah Vihear Chas ({len(objs)} batched temple materials)", flush=True)
    return objs
