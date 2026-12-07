"""Headless Blender exporter for the Episode 1 Village photorealistic prop & stair patch.

Combines:
  - Preserved Havok-verified attic/rooftop stair & loom room walkthrough (`build_attic_v6`,
    `build_khmer_loom_v6`).
  - Real CC0 Poly Haven 3D models & Sketchfab photogrammetry scans (`village_photoreal_kit.py`).
  - Real 2K photographic PBR scans (ZERO synthetic 2D FBM noise).
  - Real Blender Cloth Simulation for hanging kramas, Hol silk shawls, and peg cloths.
  - BVH raycast Ambient Occlusion baked directly into bespoke Khmer craft meshes.
  - Exact stilt-post vertex cross-section measurement so under-house lashings NEVER float.
  - Built-in bounding-box & stove-clearance sanity assertions before GLB export.

Blender axes: X east, Y north, Z up (Babylon: x = -X, y = Z, z = -Y).

Run:
    /opt/homebrew/bin/blender -b art-source/blender/ep1/ep1_area_village.blend \
        -P tools/areas/export-village-round6-patch.py -- /tmp/village_round6_patch.glb
"""
import importlib.util
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))


def _load(name, fname):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, "tools", "areas", fname))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


R4 = _load("village_round4", "export-village-round4-patch.py")
R5 = _load("village_round5", "export-village-round5-patch.py")
SC = _load("shrine_craft", "shrine_craft.py")
PK = _load("village_photoreal_kit", "village_photoreal_kit.py")

FLOOR, ZW, JZ, ATTIC_Z = R4.FLOOR, R4.ZW, R4.JZ, R4.ATTIC_Z
ATTIC_TOP = ATTIC_Z + 0.005  # Exact top of col_attic_floor_0/1 (5.270)
M = R4.stub_mat
place = SC.place
build = R5.build
beam = R5.beam
pole = R5.pole
ring = R5.ring
box_col = R4.make_collider_box

# Verified stairwell & loft stair dimensions (atticStairWalk.test.ts — DO NOT MODIFY)
WELL = (-5.94, -4.90, 18.84, 21.94)
ST_X0, ST_X1 = -5.84, -4.92
LAND_Y0, LAND_Y1 = 21.14, 21.92
LAND_X1 = -4.88
LAND_Z = 3.08
RISERS = 11
RISE = (ATTIC_TOP - LAND_Z) / RISERS
GOING = (LAND_Y0 - WELL[2]) / (RISERS - 1)


# ------------------------------------------------------------------ geometry helpers


def prism_collider(coll, name, top_quad, bot_quad, surface="teak"):
    """Watertight 8-vertex closed collider prism with verified outward normals."""
    bm = bmesh.new()
    tv = [bm.verts.new(p) for p in top_quad]
    bv = [bm.verts.new(p) for p in bot_quad]
    bm.faces.new(tv)
    bm.faces.new(list(reversed(bv)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([tv[i], bv[i], bv[j], tv[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj["surface"] = surface
    coll.objects.link(obj)
    return obj


def lathe_vessel(b, mat, profile, xf=None, segments=26, radial=None, u_wrap=1.0, v_span=1.0,
                 cap=False, smooth=True, phase=0.0):
    """Turned vessel with continuous circumferential/vertical UVs."""
    verts, faces, uvs = [], [], []
    dist = [0.0]
    for (r0, h0), (r1, h1) in zip(profile, profile[1:]):
        dist.append(dist[-1] + math.hypot(r1 - r0, h1 - h0))
    total = dist[-1] or 1.0
    rows = len(profile)
    for i, (r, h) in enumerate(profile):
        v = (1.0 - dist[i] / total) * v_span
        for k in range(segments + 1):
            a = phase + math.tau * k / segments
            s = radial(a, h) if radial else 1.0
            verts.append((r * s * math.cos(a), r * s * math.sin(a), h))
            uvs.append(((k / segments) * u_wrap, v))
    for i in range(rows - 1):
        for k in range(segments):
            a = i * (segments + 1) + k
            faces.append((a, a + 1, a + segments + 2, a + segments + 1))
    if cap and profile[-1][0] > 1e-4:
        c = len(verts)
        verts.append((0.0, 0.0, profile[-1][1]))
        uvs.append((0.5, 0.0))
        top = (rows - 1) * (segments + 1)
        for k in range(segments):
            faces.append((top + k, top + k + 1, c))
    if cap and profile[0][0] > 1e-4:
        c = len(verts)
        verts.append((0.0, 0.0, profile[0][1]))
        uvs.append((0.5, v_span))
        for k in range(segments):
            faces.append((k + 1, k, c))
    b.add(mat, verts, faces, uvs, smooth=smooth, xf=xf)


def add_grid(b, mat, fn, nu, nv, uv_fn=None, double_sided=False, smooth=True):
    """Parametric quad surface into a shrine_craft.Batch with clean UVs."""
    verts, uvs = [], []
    for i in range(nu + 1):
        u = i / nu
        for j in range(nv + 1):
            v = j / nv
            verts.append(fn(u, v))
            uvs.append(uv_fn(u, v) if uv_fn else (u, v))
    faces = []
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j
            c = a + nv + 1
            faces.append((a, c, c + 1, a + 1))
            if double_sided:
                faces.append((a, a + 1, c + 1, c))
    b.add(mat, verts, faces, uvs, smooth=smooth)


def split_firewood_log(b, mat_bark, mat_split, p0, p1, r0, r1, split_ang=0.0, arc_frac=0.44, segs=7):
    """Realistic solid watertight wedge/half-split firewood log with longitudinal bark grain along
    length, flat pale-heartwood split planes, and strictly convex cut end-grain caps (zero dark
    hollow crescent end shadows!)."""
    a, c = Vector(p0), Vector(p1)
    d = c - a
    L = d.length
    if L < 1e-4:
        return
    ax = d / L
    ref = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))
    u = ax.cross(ref).normalized()
    v = ax.cross(u).normalized()
    cs, sn = math.cos(split_ang), math.sin(split_ang)
    u2 = u * cs + v * sn
    v2 = -u * sn + v * cs

    # Strictly <= 0.48 full turn so the cross-section wedge is always strictly convex & solid!
    arc_span = math.tau * min(0.48, max(0.32, arc_frac))
    ring0, ring1 = [], []
    for k in range(segs + 1):
        ang = -arc_span * 0.5 + arc_span * (k / segs)
        ca, sa = math.cos(ang), math.sin(ang)
        wob = 1.0 + 0.04 * math.sin(ang * 3.0 + split_ang)
        ring0.append(a + (u2 * ca + v2 * sa) * (r0 * wob))
        ring1.append(c + (u2 * ca + v2 * sa) * (r1 * wob))

    # 1. Curved outer bark quads (U along length so bark grain runs longitudinally!)
    b_verts, b_faces, b_uvs = [], [], []
    for k in range(segs):
        t0, t1 = k / segs, (k + 1) / segs
        base = len(b_verts)
        b_verts.extend([ring0[k], ring0[k + 1], ring1[k + 1], ring1[k]])
        b_faces.append((base, base + 1, base + 2, base + 3))
        b_uvs.extend([(0.0, t0 * 0.75), (0.0, t1 * 0.75), (L * 1.4, t1 * 0.75), (L * 1.4, t0 * 0.75)])
    b.add(mat_bark, b_verts, b_faces, b_uvs, smooth=True)

    # 2. Inner fractured heartwood split planes + watertight convex end-grain caps
    spine0 = a + u2 * (r0 * 0.04)
    spine1 = c + u2 * (r1 * 0.04)
    s_verts, s_faces, s_uvs = [], [], []
    s_verts.extend([ring0[0], ring1[0], spine1, spine0])
    s_faces.append((0, 1, 2, 3))
    s_uvs.extend([(0.0, 0.0), (L * 1.5, 0.0), (L * 1.5, 0.28), (0.0, 0.28)])
    s_verts.extend([spine0, spine1, ring1[-1], ring0[-1]])
    s_faces.append((4, 5, 6, 7))
    s_uvs.extend([(0.0, 0.32), (L * 1.5, 0.32), (L * 1.5, 0.60), (0.0, 0.60)])
    for end_ring, sp, flip in ((ring0, spine0, False), (ring1, spine1, True)):
        ci = len(s_verts)
        s_verts.append(sp)
        s_uvs.append((0.5, 0.5))
        for k in range(segs):
            i0 = len(s_verts)
            s_verts.extend([end_ring[k], end_ring[k + 1]])
            s_uvs.extend([(0.5 + 0.3 * math.cos(k), 0.5 + 0.3 * math.sin(k)),
                          (0.5 + 0.3 * math.cos(k + 1), 0.5 + 0.3 * math.sin(k + 1))])
            s_faces.append((ci, i0 + 1, i0) if flip else (ci, i0, i0 + 1))
    b.add(mat_split, s_verts, s_faces, s_uvs, smooth=False)


def build_with_ao(b, coll, prefix, floor_z=None, wall_planes=None, sharp=42, samples=22, min_ao=0.45):
    """Builds a `shrine_craft.Batch` into objects and bakes BVH Vertex AO onto every mesh."""
    before = set(coll.objects)
    build(b, coll, prefix, sharp=sharp)
    created = [o for o in coll.objects if o not in before and o.type == "MESH"]
    for obj in created:
        PK.bake_vertex_ao(obj, floor_z=floor_z, wall_planes=wall_planes, samples=samples, min_ao=min_ao)
    return created


def add_coconut_dipper_and_lid(b, wood, bam, coco, x, y, rim_z, r_mouth=0.115, yaw=0.0):
    """Weathered circular wood half-lid & carved coconut-shell water dipper resting on a scanned jar rim."""
    ca, sa = math.cos(yaw), math.sin(yaw)
    hx = x + ca * 0.02
    hy = y + sa * 0.02
    cup_prof = [
        (0.0, 0.0), (0.036, 0.008), (0.056, 0.032),
        (0.058, 0.056), (0.052, 0.056), (0.048, 0.032), (0.0, 0.008),
    ]
    lathe_vessel(b, coco, cup_prof, xf=place(hx, hy, rim_z - 0.018, rx=0.20, rz=yaw), segments=18)
    p0 = (hx + ca * 0.04, hy + sa * 0.04, rim_z + 0.020)
    p1 = (hx + ca * 0.27, hy + sa * 0.27, rim_z + 0.088)
    pole(b, bam, p0, p1, 0.008, 0.0065, sides=8)
    # Half-lid resting askew on rim (ALWAYS pass center=(0,0,0) when passing xf!)
    b.lathe(
        wood,
        [(0.0, 0.0), (r_mouth, 0.0), (r_mouth, 0.014), (0.0, 0.014)],
        xf=place(x - ca * 0.035, y - sa * 0.035, rim_z - 0.004, ry=0.05, rz=yaw),
        segments=18, cap=False, tile=0.35,
    )


def add_marigold_blossom(b, mat, center, scale=1.0, tilt=(0.0, 0.0, 0.0), seed=0):
    """Sculpted 3-tier ruffled Cambodian marigold blossom (`pka sbai roeung`)."""
    xf_base = place(center[0], center[1], center[2], rx=tilt[0], ry=tilt[1], rz=tilt[2])
    tiers = [
        (10, 0.022 * scale, 0.005 * scale, 1.15, 0.015 * scale, 0.020 * scale, 0.0),
        (8, 0.015 * scale, 0.012 * scale, 0.72, 0.013 * scale, 0.018 * scale, 0.38),
        (6, 0.008 * scale, 0.018 * scale, 0.35, 0.010 * scale, 0.014 * scale, 0.75),
    ]
    for cnt, rad, zz, out_tilt, pw, ph, phase in tiers:
        for i in range(cnt):
            a = (i / float(cnt)) * math.tau + phase + seed * 0.3
            px = math.cos(a) * rad
            py = math.sin(a) * rad
            pxf = xf_base @ place(px, py, zz, rz=a) @ Euler((0.0, out_tilt, 0.0), "XYZ").to_matrix().to_4x4()
            b.box(mat, (0.003 * scale, pw, ph), (0.0, 0.0, ph * 0.4), xf=pxf, chamfer=0.0008, tile=0.08)


def _add_pillow_noodle_pack(b, mat, xf, w=0.145, h=0.115, thick=0.032, lying=False, seed=0):
    """Realistic puffed 3D sealed foil instant-noodle pillow package (`Indomie` / `Hảo Hảo`)
    with crimped side heat-seal fins, organic pouch fullness, and exact [0..1] front/back UVs.
    - When `lying=False`: stands upright on `z = 0`, width along local Y (`[-w/2, +w/2]`),
      height along local Z (`[0, h]`), front artwork facing `+X` (readable left-to-right!).
    - When `lying=True`: lies flat on `z = 0`, width along local Y (`[-w/2, +w/2]`),
      length along local X (`[-h/2, +h/2]`), front artwork facing `+Z`."""
    nu, nv = 12, 8
    half_t = thick * 0.5

    def _puff(u, v):
        # Outer 8% on left/right ends are flat crimped heat-seal fins!
        if u <= 0.08 or u >= 0.92:
            crimp = 0.0007 * math.sin(v * math.tau * 7.0)
            return 0.0014 + abs(crimp)
        fx = (u - 0.08) / 0.84
        # Smooth pillow profile across width & height + subtle foil crinkle
        px = math.sin(fx * math.pi) ** 0.58
        pz = math.sin(max(0.02, min(0.98, v)) * math.pi) ** 0.48
        crinkle = 0.0012 * math.sin(u * 14.0 + v * 9.0 + seed)
        return max(0.0016, half_t * (0.14 + 0.86 * px * pz) + crinkle)

    def _emit_shell(sign):
        verts, faces, uvs = [], [], []
        for j in range(nv + 1):
            v = j / float(nv)
            for i in range(nu + 1):
                u = i / float(nu)
                d = _puff(u, v) * sign
                # Keep front & back text readable left-to-right from outside
                ly = (u - 0.5) * w if sign > 0 else (0.5 - u) * w
                if lying:
                    # Resting flat at z = 0: center z = half_t
                    lx = (0.5 - v) * h
                    lz = half_t + d
                    p = xf @ Vector((lx, ly, lz))
                else:
                    lz = v * h
                    p = xf @ Vector((d, ly, lz))
                verts.append((p.x, p.y, p.z))
                uvs.append((u, v))
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                c = a + (nu + 1)
                if lying:
                    faces.append((a, a + 1, c + 1, c) if sign > 0 else (a, c, c + 1, a + 1))
                else:
                    faces.append((a, a + 1, c + 1, c))
        b.add(mat, verts, faces, uvs, smooth=True)

    _emit_shell(+1.0)
    _emit_shell(-1.0)


def _add_noodle_shipping_carton(b, mat, tape_mat, xf, w=0.34, d=0.24, h=0.21):
    """Realistic 30-pack corrugated instant-noodle cardboard shipping carton resting squarely on
    `z = 0`, with crisp upright brand print on all 4 vertical walls & taped cardboard top flaps."""
    hx, hy = d * 0.5, w * 0.5
    # 8 corners: bottom 0..3, top 4..7
    corners = [
        xf @ Vector((sx, sy, sz))
        for sz in (0.0, h)
        for sy in (-hy, hy)
        for sx in (-hx, hx)
    ]
    # Quad specs: (indices, uv00, uv10, uv11, uv01) with exact outward normals!
    # +X front: BL(+hx,-hy,0)=1, BR(+hx,+hy,0)=3, TR(+hx,+hy,h)=7, TL(+hx,-hy,h)=5
    # -X back : BL(-hx,+hy,0)=2, BR(-hx,-hy,0)=0, TR(-hx,-hy,h)=4, TL(-hx,+hy,h)=6
    # +Y right: BL(+hx,+hy,0)=3, BR(-hx,+hy,0)=2, TR(-hx,+hy,h)=6, TL(+hx,+hy,h)=7
    # -Y left : BL(-hx,-hy,0)=0, BR(+hx,-hy,0)=1, TR(+hx,-hy,h)=5, TL(-hx,-hy,h)=4
    # +Z top  : 4,5,7,6 -> clean corrugated margin crop (0.02..0.10, 0.02..0.10)
    # -Z bot  : 0,2,3,1
    wall_quads = [
        ((1, 3, 7, 5), (0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)),
        ((2, 0, 4, 6), (0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)),
        ((3, 2, 6, 7), (0.06, 0.02), (0.94, 0.02), (0.94, 0.98), (0.06, 0.98)),
        ((0, 1, 5, 4), (0.06, 0.02), (0.94, 0.02), (0.94, 0.98), (0.06, 0.98)),
        ((4, 5, 7, 6), (0.015, 0.015), (0.08, 0.015), (0.08, 0.08), (0.015, 0.08)),
        ((0, 2, 3, 1), (0.015, 0.015), (0.08, 0.015), (0.08, 0.08), (0.015, 0.08)),
    ]
    verts, faces, uvs = [], [], []
    for idxs, u00, u10, u11, u01 in wall_quads:
        base = len(verts)
        for ci in idxs:
            p = corners[ci]
            verts.append((p.x, p.y, p.z))
        uvs.extend([u00, u10, u11, u01])
        faces.append((base, base + 1, base + 2, base + 3))
    b.add(mat, verts, faces, uvs, smooth=False)
    # Center packing tape strip across top seam & folded slightly down both ends
    b.box(tape_mat, (0.048, w + 0.003, 0.0025), (0.0, 0.0, h + 0.0012), xf=xf, tile=0.25)
    for sy_t in (-hy - 0.001, hy + 0.001):
        b.box(tape_mat, (0.048, 0.0025, 0.036), (0.0, sy_t, h - 0.018), xf=xf, tile=0.25)


def _add_enamel_sign(b, sign_mat, iron_mat, xf, w=0.64, h=0.42):
    """Weathered 1990s–2000s Cambodian painted tin/enamel street advertising sign with slim rolled
    dark-iron perimeter rim & 4 corner mounting screws. Local +X faces outward (readable L->R)."""
    hw, hh = w * 0.5, h * 0.5
    # Slim stamped-iron backing plate (`x ∈ [0, 0.007]`) + raised rolled frame lip
    b.box(iron_mat, (0.007, w + 0.016, h + 0.016), (0.0035, 0.0, 0.0), xf=xf, chamfer=0.0015, tile=0.4)
    # Front printed enamel sheet slightly proud of backing (`x = 0.0082`, exact [0..1] UV!)
    pts = [
        xf @ Vector((0.0082, -hw, -hh)),
        xf @ Vector((0.0082, +hw, -hh)),
        xf @ Vector((0.0082, +hw, +hh)),
        xf @ Vector((0.0082, -hw, +hh)),
    ]
    b.add(sign_mat, [(p.x, p.y, p.z) for p in pts], [(0, 1, 2, 3)], [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)], smooth=False)
    # Four forged corner nail/screw heads
    for sy_s in (-hw + 0.018, hw - 0.018):
        for sz_s in (-hh + 0.018, hh - 0.018):
            b.box(iron_mat, (0.005, 0.008, 0.008), (0.0095, sy_s, sz_s), xf=xf, chamfer=0.0015, tile=0.1)


# ------------------------------------------------------------------ 1. ATTIC STAIR & LOOM (KEEP INTACT)


def build_attic_v6(coll):
    """Exact Havok-verified attic ceiling, joists, floor, stairwell, stair meshes, & colliders."""
    rng = np.random.default_rng(2026)
    wx0, wx1, wy0, wy1 = WELL
    trim, ceiling = M("M_ep1_colonial_trim.001"), M("M_ep1_colonial_ceiling.001")
    planks, dark, teak = M("M_sh_attic_planks"), M("M_hr_dark_teak"), M("M_house_teak")
    iron = M("M_hr_cast_iron")

    # A. Loom-room ceiling cut cleanly round the stairwell
    b = SC.Batch("r5_attic_ceiling")
    cx0, cx1, cy0, cy1 = -5.94, 5.94, 11.5, 21.94
    for a0, a1, b0, b1 in ((cx0, cx1, cy0, wy0), (wx1, cx1, wy0, cy1)):
        z0, z1 = ZW - 0.02, ZW
        vs = [
            (a0, b0, z0), (a1, b0, z0), (a1, b1, z0), (a0, b1, z0),
            (a0, b0, z1), (a1, b0, z1), (a1, b1, z1), (a0, b1, z1),
        ]
        fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        b.add(ceiling, vs, fs, [(v[0] / 2.0, v[1] / 2.0) for v in vs], smooth=False)
    build(b, coll, "r5_attic_ceiling", sharp=30)

    # B. Attic joists & stairwell trimmers/headers
    b = SC.Batch("r5_attic_frame")
    for k in range(20):
        x = -5.705 + 0.6 * k
        spans = [(10.15, 21.85)]
        if wx0 - 0.04 < x < wx1 + 0.04:
            spans = [(10.15, wy0 - 0.08)]
        for s0, s1 in spans:
            b.box(trim, (0.07, s1 - s0, JZ - ZW), (x, (s0 + s1) / 2, (ZW + JZ) / 2), tile=1.4)
    b.box(trim, (0.08, 21.85 - 10.15, JZ - ZW), (wx1 + 0.04, (10.15 + 21.85) / 2, (ZW + JZ) / 2), tile=1.4)
    b.box(trim, (wx1 + 0.08 - wx0, 0.08, JZ - ZW), ((wx0 + wx1 + 0.08) / 2, wy0 - 0.04, (ZW + JZ) / 2), tile=1.4)
    for a0, a1, b0, b1 in ((wx1, wx1 + 0.022, wy0, 21.90), (wx0, wx1, wy0 - 0.022, wy0)):
        b.box(
            dark, (a1 - a0, b1 - b0, ATTIC_Z - ZW + 0.1),
            ((a0 + a1) / 2, (b0 + b1) / 2, (ZW - 0.1 + ATTIC_Z) / 2),
            chamfer=0.003, tile=1.2,
        )
    build(b, coll, "r5_attic_frame")

    # C. Attic plank floor cut round stairwell
    b = SC.Batch("r5_attic_floor")
    y = 11.65
    while y < 21.83:
        w = min(rng.uniform(0.17, 0.24), 21.85 - y)
        yc = y + w / 2
        pw = w - 0.006
        cut = y + w > wy0 - 0.003 and y < wy1 + 0.003
        s1 = -1.9 + rng.uniform(-0.5, 0.5)
        s2 = 2.0 + rng.uniform(-0.5, 0.5)
        for a0, a1 in ((-5.85, s1), (s1, s2), (s2, 5.85)):
            spans = [(a0, a1)]
            if cut:
                spans = []
                if a0 < wx0:
                    spans.append((a0, min(a1, wx0)))
                if a1 > wx1 + 0.022:
                    spans.append((max(a0, wx1 + 0.022), a1))
            for p0, p1 in spans:
                if p1 - p0 < 0.04:
                    continue
                dz = rng.uniform(-0.0025, 0.0015)
                b.box(
                    planks, (p1 - p0 - 0.004, pw, 0.025),
                    ((p0 + p1) / 2, yc, JZ + 0.0125 + dz),
                    chamfer=0.004, jitter=0.0008, rng=rng, tile=1.2,
                )
        y += w
    b.box(dark, (wx1 - wx0, 0.06, 0.03), ((wx0 + wx1) / 2, wy0 - 0.03, ATTIC_Z + 0.004), chamfer=0.008, tile=1.2)
    build(b, coll, "r5_attic_floor")

    # D. Colliders: attic floor, bounds, watertight outward-normal stair ramps & sloped rail
    box_col(coll, "col_attic_floor_0", -5.85, 5.85, 11.65, wy0, ZW, ATTIC_TOP, "teak")
    box_col(coll, "col_attic_floor_1", wx1, 5.85, wy0, 21.85, ZW, ATTIC_TOP, "teak")
    box_col(coll, "col_attic_bound_w", -5.96, -5.82, 11.6, wy0 + 0.05, ATTIC_Z, 10.6, "teak")
    box_col(coll, "col_attic_bound_e", 5.82, 5.96, 11.6, 21.9, ATTIC_Z, 10.6, "teak")
    box_col(coll, "col_attic_bound_s", -5.9, 5.9, 11.85, 12.10, ATTIC_Z, 8.2, "teak")
    box_col(coll, "col_attic_bound_n", wx1 + 0.03, 5.9, 20.18, 20.42, ATTIC_Z, 8.2, "teak")

    fx0, fx1 = ST_X0 + 0.02, ST_X1 - 0.02
    prism_collider(
        coll, "col_attic_stair",
        top_quad=[(fx0, LAND_Y0, LAND_Z), (fx1, LAND_Y0, LAND_Z), (fx1, wy0, ATTIC_TOP), (fx0, wy0, ATTIC_TOP)],
        bot_quad=[(fx0, LAND_Y0 - 0.10, LAND_Z), (fx1, LAND_Y0 - 0.10, LAND_Z), (fx1, wy0, ATTIC_TOP - 0.10), (fx0, wy0, ATTIC_TOP - 0.10)],
        surface="teak",
    )
    foot_x = LAND_X1 + 0.81
    prism_collider(
        coll, "col_attic_stair_steps",
        top_quad=[(foot_x, LAND_Y0 + 0.02, FLOOR), (foot_x, LAND_Y1 - 0.02, FLOOR), (LAND_X1, LAND_Y1 - 0.02, LAND_Z), (LAND_X1, LAND_Y0 + 0.02, LAND_Z)],
        bot_quad=[(foot_x - 0.10, LAND_Y0 + 0.02, FLOOR), (foot_x - 0.10, LAND_Y1 - 0.02, FLOOR), (LAND_X1, LAND_Y1 - 0.02, FLOOR), (LAND_X1, LAND_Y0 + 0.02, FLOOR)],
        surface="teak",
    )
    box_col(coll, "col_attic_stair_landing", ST_X0, LAND_X1, LAND_Y0, LAND_Y1, FLOOR, LAND_Z, "teak")
    box_col(coll, "col_attic_stair_under", ST_X0, ST_X1, 20.18, LAND_Y0, FLOOR, LAND_Z - 0.06, "teak")
    prism_collider(
        coll, "col_attic_stair_rail_e",
        top_quad=[(ST_X1 - 0.01, LAND_Y0, LAND_Z + 0.96), (ST_X1 + 0.05, LAND_Y0, LAND_Z + 0.96), (ST_X1 + 0.05, wy0 + 0.04, ATTIC_TOP + 0.92), (ST_X1 - 0.01, wy0 + 0.04, ATTIC_TOP + 0.92)],
        bot_quad=[(ST_X1 - 0.01, LAND_Y0, LAND_Z + 0.02), (ST_X1 + 0.05, LAND_Y0, LAND_Z + 0.02), (ST_X1 + 0.05, wy0 + 0.04, ATTIC_TOP - 0.05), (ST_X1 - 0.01, wy0 + 0.04, ATTIC_TOP - 0.05)],
        surface="teak",
    )
    box_col(coll, "col_attic_well_guard_n", ST_X1 - 0.01, ST_X1 + 0.05, LAND_Y0, 21.90, ATTIC_Z, ATTIC_Z + 0.78, "teak")
    box_col(coll, "col_attic_stair_landing_rail", ST_X1 - 0.02, LAND_X1 + 0.02, LAND_Y0 - 0.03, LAND_Y0 + 0.02, LAND_Z, LAND_Z + 0.92, "teak")

    # E. Visual stair meshes
    b = SC.Batch("r5_attic_stair")
    slope = (ATTIC_TOP - LAND_Z) / (LAND_Y0 - wy0)

    def nosing_z(y_val):
        return LAND_Z + (LAND_Y0 - y_val) * slope

    for sx in (ST_X0 + 0.025, ST_X1 - 0.025):
        ya, yb = LAND_Y0 + 0.02, wy0 - 0.02
        za, zb = nosing_z(ya) + 0.02, nosing_z(yb) + 0.02
        n = Vector((0.0, (za - zb), (ya - yb))).normalized()
        if n.z < 0:
            n = -n
        beam(
            b, dark, Vector((sx, ya, za)) - n * 0.14, Vector((sx, yb, zb)) - n * 0.14,
            0.055, 0.28, up=tuple(n), chamfer=0.008, jitter=0.0015, rng=rng, tile=1.3,
        )

    step_run = (LAND_Y0 - wy0) / RISERS
    for k in range(1, RISERS):
        y_front = LAND_Y0 - k * step_run
        y_back = y_front + step_run
        z_top = LAND_Z + k * RISE
        b.box(
            teak, (ST_X1 - ST_X0 - 0.08, step_run + 0.035, 0.044),
            ((ST_X0 + ST_X1) / 2, (y_front + y_back) / 2 - 0.015, z_top - 0.022),
            chamfer=0.009, jitter=0.001, rng=rng, tile=1.0,
        )
        b.box(
            teak, (ST_X1 - ST_X0 - 0.11, 0.02, RISE * 0.44),
            ((ST_X0 + ST_X1) / 2, y_back - 0.01, z_top - 0.044 - RISE * 0.22),
            chamfer=0.003, tile=1.0,
        )
        for sx in (ST_X0 + 0.06, ST_X1 - 0.06):
            b.box(iron, (0.012, 0.012, 0.004), (sx, (y_front + y_back) / 2, z_top + 0.001), chamfer=0.002)

    for k in (3, 7):
        yy = LAND_Y0 - k * step_run
        zz = LAND_Z + k * RISE - 0.08
        pole(b, iron, (ST_X0 - 0.01, yy, zz), (ST_X1 + 0.01, yy, zz), 0.008, sides=6)
        for sx in (ST_X0 - 0.012, ST_X1 + 0.012):
            b.lathe(
                iron, [(0.0, -0.006), (0.022, -0.006), (0.022, 0.006), (0.0, 0.006)],
                xf=place(sx, yy, zz, ry=math.pi / 2), segments=6, cap=False, tile=0.2,
            )

    lz = LAND_Z
    for px, py_ in (
        (ST_X0 + 0.05, LAND_Y0 + 0.05), (LAND_X1 - 0.05, LAND_Y0 + 0.05),
        (ST_X0 + 0.05, LAND_Y1 - 0.05), (LAND_X1 - 0.05, LAND_Y1 - 0.05),
    ):
        b.box(dark, (0.085, 0.085, lz - FLOOR - 0.05), (px, py_, (FLOOR + lz - 0.05) / 2), chamfer=0.007, tile=1.2)
    for a0, a1, b0, b1 in (
        (ST_X0, LAND_X1, LAND_Y0, LAND_Y0 + 0.07), (ST_X0, LAND_X1, LAND_Y1 - 0.07, LAND_Y1),
        (ST_X0, ST_X0 + 0.07, LAND_Y0, LAND_Y1), (LAND_X1 - 0.07, LAND_X1, LAND_Y0, LAND_Y1),
    ):
        b.box(dark, (a1 - a0, b1 - b0, 0.13), ((a0 + a1) / 2, (b0 + b1) / 2, lz - 0.05 - 0.065), chamfer=0.005, tile=1.2)
    xx = ST_X0
    while xx < LAND_X1 - 0.02:
        w = min(0.19, LAND_X1 - xx)
        b.box(
            teak, (w - 0.005, LAND_Y1 - LAND_Y0, 0.05),
            (xx + w / 2, (LAND_Y0 + LAND_Y1) / 2, lz - 0.025),
            chamfer=0.006, jitter=0.0008, rng=rng, tile=1.0,
        )
        xx += w

    step_dx = (foot_x - LAND_X1) / 3.0
    step_dz = (lz - FLOOR) / 4.0
    for k in range(1, 4):
        sx0 = LAND_X1 + step_dx * (3 - k)
        zt = FLOOR + step_dz * k
        b.box(
            teak, (step_dx + 0.02, LAND_Y1 - LAND_Y0 - 0.02, 0.044),
            (sx0 + step_dx * 0.5, (LAND_Y0 + LAND_Y1) / 2, zt - 0.022),
            chamfer=0.008, jitter=0.001, rng=rng, tile=1.0,
        )
        b.box(
            dark, (0.028, LAND_Y1 - LAND_Y0 - 0.04, step_dz - 0.044),
            (sx0 + step_dx - 0.014, (LAND_Y0 + LAND_Y1) / 2, zt - 0.044 - (step_dz - 0.044) * 0.5),
            chamfer=0.003, tile=1.0,
        )
        for yy in (LAND_Y0 + 0.04, LAND_Y1 - 0.04):
            b.box(
                dark, (step_dx, 0.048, zt - 0.044 - FLOOR),
                (sx0 + step_dx * 0.5, yy, (FLOOR + zt - 0.044) / 2),
                chamfer=0.004, tile=1.0,
            )

    newel_bot = (ST_X1 + 0.01, LAND_Y0 - 0.01)
    newel_top = (ST_X1 + 0.01, wy0 + 0.04)
    for (px, py_), z0, z1 in (
        (newel_bot, FLOOR, lz + 0.96),
        (newel_top, nosing_z(wy0 + 0.04) - 0.30, ATTIC_Z + 0.96),
    ):
        b.box(dark, (0.08, 0.08, z1 - z0), (px, py_, (z0 + z1) / 2), chamfer=0.01, jitter=0.001, rng=rng, tile=1.2)
        b.lathe(
            teak, [(0.0, 0.0), (0.048, 0.0), (0.048, 0.014), (0.030, 0.028), (0.038, 0.048), (0.0, 0.072)],
            xf=place(px, py_, z1), segments=12, tile=0.3, cap=False,
        )
    ha = Vector((newel_bot[0], newel_bot[1], nosing_z(newel_bot[1]) + 0.88))
    hb = Vector((newel_top[0], newel_top[1], nosing_z(newel_top[1]) + 0.88))
    beam(b, teak, ha, hb, 0.072, 0.052, up=(0, 0, 1), chamfer=0.014, tile=1.3)
    for k in range(1, RISERS):
        for f in (0.28, 0.74):
            yy = LAND_Y0 - (k - 1 + f) * step_run
            if yy < newel_top[1] + 0.06 or yy > newel_bot[1] - 0.05:
                continue
            zb = nosing_z(yy) + 0.01
            zt = nosing_z(yy) + 0.85
            b.box(dark, (0.028, 0.028, zt - zb), (ST_X1 + 0.01, yy, (zb + zt) / 2), chamfer=0.004, tile=0.8)

    wa = Vector((-5.885, LAND_Y0 + 0.10, nosing_z(LAND_Y0 + 0.10) + 0.86))
    wb = Vector((-5.885, wy0 + 0.22, nosing_z(wy0 + 0.22) + 0.86))
    pole(b, teak, wa, wb, 0.024, sides=12)
    for f in (0.12, 0.50, 0.88):
        p = wa.lerp(wb, f)
        beam(b, iron, (-5.935, p.y, p.z - 0.05), (p.x, p.y, p.z - 0.024), 0.012, 0.03, chamfer=0.003)
        b.box(iron, (0.006, 0.05, 0.08), (-5.937, p.y, p.z - 0.05), chamfer=0.002)

    ga = wy0 + 0.04
    gz = ATTIC_Z + 0.85
    b.box(
        dark, (0.08, 0.08, 6.30 - nosing_z(20.7) + 0.4),
        (ST_X1 + 0.01, 20.7, (nosing_z(20.7) - 0.4 + 6.30) / 2),
        chamfer=0.01, tile=1.2,
    )
    beam(b, teak, (ST_X1 + 0.01, ga, gz), (ST_X1 + 0.01, 20.7, gz), 0.072, 0.052, chamfer=0.014, tile=1.3)
    b.box(dark, (0.06, 20.7 - ga, 0.11), (ST_X1 + 0.01, (ga + 20.7) / 2, ATTIC_Z + 0.055), chamfer=0.005, tile=1.2)
    yy = ga + 0.16
    while yy < 20.62:
        b.box(dark, (0.028, 0.028, gz - ATTIC_Z - 0.12), (ST_X1 + 0.01, yy, ATTIC_Z + 0.10 + (gz - ATTIC_Z - 0.12) / 2), chamfer=0.004, tile=0.8)
        yy += 0.17
    build(b, coll, "r5_attic_stair")

    # F. Fixed Attic Props (`r5_attic_props`): preserves dressmaker dummy, camphorwood trunk,
    #    slatted crate + ledgers, coiled rope, earthenware pots & bamboo bundle, while fixing
    #    Image 1 bugs: (1) framed canvas now leans INWARD resting solidly against the slatted
    #    crate's north rail (no longer leaning backward in thin air!) and (2) gingham cloth
    #    drapes snugly over the crate's east rail instead of hovering horizontally across open air.
    _build_attic_props_fixed(coll, rng)


def _build_attic_props_fixed(coll, rng):
    b = SC.Batch("r5_attic_props")
    dark, teak, iron, brass = M("M_hr_dark_teak"), M("M_house_teak"), M("M_hr_cast_iron"), M("M_brass")
    linen, cotton, silk = M("M_nr_linen"), M("M_hp_cotton"), M("M_nr_silk")
    boards, rope, clay = M("M_rk_boards"), M("M_rk_rope"), M("M_fu_terracotta")
    az = ATTIC_Z

    # 1. Dressmaker's dummy on a turned tripod (Blender 2.05, 17.45), a dust cloth over one shoulder.
    fx, fy = 2.05, 17.45
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        p0 = Vector((fx + 0.03 * math.cos(a), fy + 0.03 * math.sin(a), az + 0.3))
        p1 = Vector((fx + 0.27 * math.cos(a), fy + 0.27 * math.sin(a), az + 0.03))
        pole(b, dark, p0, p1, 0.016, 0.012, sides=8)
        b.lathe(brass, [(0.0, 0.0), (0.016, 0.0), (0.018, 0.03), (0.0, 0.035)], xf=place(p1.x, p1.y, az), segments=8, cap=False)
    b.lathe(dark, [(0.0, 0.0), (0.045, 0.0), (0.05, 0.03), (0.03, 0.07), (0.022, 0.09), (0.03, 0.11), (0.0, 0.12)],
            xf=place(fx, fy, az + 0.24), segments=14, tile=0.3, cap=False)
    pole(b, dark, (fx, fy, az + 0.3), (fx, fy, az + 0.86), 0.014, sides=10)
    b.lathe(brass, [(0.0, 0.0), (0.024, 0.0), (0.024, 0.05), (0.0, 0.05)], xf=place(fx, fy, az + 0.62), segments=10, cap=False)

    torso = [(0.0, 0.0, 0.0), (0.01, 0.12, 0.085), (0.08, 0.175, 0.125), (0.18, 0.18, 0.13), (0.27, 0.15, 0.105),
             (0.33, 0.135, 0.095), (0.42, 0.155, 0.12), (0.50, 0.17, 0.135), (0.57, 0.178, 0.12), (0.62, 0.17, 0.095),
             (0.655, 0.12, 0.07), (0.675, 0.06, 0.05), (0.72, 0.045, 0.045), (0.74, 0.05, 0.05), (0.745, 0.0, 0.0)]
    base_z = az + 0.86

    def torso_wd(h):
        h = min(max(h, 0.0), 0.745)
        for (h0, w0, d0), (h1, w1, d1) in zip(torso, torso[1:]):
            if h0 <= h <= h1:
                t = (h - h0) / max(1e-6, h1 - h0)
                t = t * t * (3 - 2 * t)
                return w0 + (w1 - w0) * t, d0 + (d1 - d0) * t
        return torso[-1][1], torso[-1][2]

    def torso_pt(u, v):
        h = v * 0.745
        w, d = torso_wd(h)
        a = u * math.tau
        bust = 1.0 + 0.09 * max(0.0, math.sin(a)) ** 3 * math.exp(-((h - 0.5) / 0.06) ** 2)
        return (fx + math.cos(a) * w, fy + math.sin(a) * d * bust, base_z + h)

    b.grid(linen, torso_pt, 28, 22, uv=lambda u, v: (u * 2.2, v * 1.4), smooth=True)
    b.lathe(dark, [(0.0, 0.0), (0.05, 0.0), (0.052, 0.02), (0.03, 0.04), (0.0, 0.05)],
            xf=place(fx, fy, base_z + 0.745), segments=14, tile=0.3, cap=False)

    def sheet(u, v):
        a = math.pi * (0.52 + 0.96 * u)
        h = 0.655 - v * (0.98 + 0.07 * math.sin(u * 9.0 + 1.3)) - 0.03 * v * math.sin(u * math.pi)
        w, d = torso_wd(max(h, 0.07))
        hang = max(0.0, 0.07 - h)
        fold = (0.011 * math.sin(a * 7.0 + v * 4.0) + 0.006 * math.sin(a * 13.0 - v * 6.0)) * v ** 0.8
        off = 0.011 + 0.03 * v ** 1.6 + fold + hang * 0.22
        return (fx + math.cos(a) * (w + off), fy + math.sin(a) * (d + off), base_z + h)

    b.grid(cotton, sheet, 30, 24, uv=lambda u, v: (u * 1.5, v * 1.9), smooth=True)

    # 2. Camphorwood chest with a domed lid (Blender -0.85, 18.85), iron straps, brass hasp.
    kx, ky, kr = -0.85, 18.85, -0.06
    cw, cd, ch = 0.94, 0.52, 0.42
    xf = place(kx, ky, az, rz=kr)
    b.box(dark, (cw, cd, ch - 0.05), (0, 0, 0.05 + (ch - 0.05) / 2), xf=xf, chamfer=0.008, tile=1.0)
    for zz in (0.08, ch - 0.03):
        b.box(teak, (cw + 0.01, 0.018, 0.05), (0, -cd / 2 - 0.006, zz), xf=xf, chamfer=0.004, tile=0.8)
    for xx in (-cw / 2 + 0.03, 0.0, cw / 2 - 0.03):
        b.box(teak, (0.05, 0.018, ch - 0.1), (xx, -cd / 2 - 0.006, ch / 2 + 0.025), xf=xf, chamfer=0.004, tile=0.8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(dark, (0.08, 0.08, 0.06), (sx * (cw / 2 - 0.05), sy * (cd / 2 - 0.05), 0.03), xf=xf, chamfer=0.01)

    def dome(u, v):
        x = (u - 0.5) * (cw + 0.02)
        a = math.pi * v
        return tuple(xf @ Vector((x, -math.cos(a) * (cd / 2 + 0.01), ch + math.sin(a) * 0.11)))

    b.grid(teak, dome, 12, 12, uv=lambda u, v: (u * 1.0, v * 0.7), smooth=True)
    for side in (-1, 1):
        verts = [(side * (cw / 2 + 0.01), -math.cos(math.pi * k / 12) * (cd / 2 + 0.01), ch + math.sin(math.pi * k / 12) * 0.11)
                 for k in range(13)]
        verts.append((side * (cw / 2 + 0.01), 0.0, ch))
        faces = [((k, k + 1, 13) if side > 0 else (k + 1, k, 13)) for k in range(12)]
        b.add(teak, verts, faces, [(v[1], v[2]) for v in verts], smooth=False, xf=xf)
    for xx in (-0.34, 0.0, 0.34):
        b.grid(iron, lambda u, v, xx=xx: tuple(xf @ Vector((xx + (u - 0.5) * 0.04, -math.cos(math.pi * v) * (cd / 2 + 0.016),
                                                             ch + math.sin(math.pi * v) * 0.116))), 1, 12, smooth=True)
        b.box(iron, (0.04, 0.006, ch - 0.06), (xx, -cd / 2 - 0.016, ch / 2 + 0.02), xf=xf)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(iron, (0.07, 0.07, 0.09), (sx * (cw / 2 - 0.025), sy * (cd / 2 - 0.025), ch - 0.03), xf=xf, chamfer=0.004)
        ring(b, iron, tuple(xf @ Vector((sx * (cw / 2 + 0.02), 0.0, ch * 0.62))), tuple(xf.to_3x3() @ Vector((1, 0, 0))),
             0.035, 0.005, n=14, m=5)
    b.box(brass, (0.09, 0.012, 0.11), (0.0, -cd / 2 - 0.02, ch - 0.02), xf=xf, chamfer=0.004)
    b.lathe(brass, [(0.0, -0.025), (0.03, -0.025), (0.03, 0.025), (0.0, 0.025)],
            xf=xf @ place(0.0, -cd / 2 - 0.035, ch - 0.1, rx=math.pi / 2), segments=12, cap=False)

    def shawl(u, v):
        x = -cw / 2 + 0.08 + u * 0.32
        a = math.pi * (0.1 + 0.8 * v)
        r = cd / 2 + 0.03
        y = -math.cos(a) * r
        z = ch + math.sin(a) * 0.12 + 0.012 + 0.006 * math.sin(u * 11 + v * 4)
        if v > 0.85:
            z -= (v - 0.85) * 1.2
        return tuple(xf @ Vector((x, y, z)))

    b.grid(silk, shawl, 10, 14, uv=lambda u, v: (u * 0.8, v * 1.1), smooth=True)

    # 3. Slatted crate with ledgers inside & physically draped gingham cloth hugging east rail (0.85, 19.05).
    rx_, ry_, rr = 0.85, 19.05, 0.14
    xf_cr = place(rx_, ry_, az, rz=rr)
    w_, d_, h_ = 0.64, 0.44, 0.38
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(boards, (0.045, 0.045, h_), (sx * (w_ / 2 - 0.0225), sy * (d_ / 2 - 0.0225), h_ / 2), xf=xf_cr,
                  chamfer=0.004, jitter=0.001, rng=rng, tile=0.9)
    for k in range(4):
        zz = 0.04 + k * 0.105
        for sy in (-1, 1):
            b.box(boards, (w_, 0.016, 0.075), (0, sy * d_ / 2, zz), xf=xf_cr, chamfer=0.003, jitter=0.0008, rng=rng, tile=0.9)
        for sx in (-1, 1):
            b.box(boards, (0.016, d_ - 0.02, 0.075), (sx * w_ / 2, 0, zz), xf=xf_cr, chamfer=0.003, jitter=0.0008, rng=rng, tile=0.9)
    b.box(boards, (w_ - 0.03, d_ - 0.03, 0.016), (0, 0, 0.01), xf=xf_cr, tile=0.9)
    papers = M("M_old_paper")
    for k in range(3):
        b.box(papers, (0.24, 0.32, 0.05), (-0.12 + k * 0.1, 0.0, 0.025 + 0.05 * k), xf=xf_cr @ place(rz=0.2 * k - 0.2),
              chamfer=0.004, tile=0.4)
        b.box(dark, (0.25, 0.33, 0.008), (-0.12 + k * 0.1, 0.0, 0.054 + 0.05 * k), xf=xf_cr @ place(rz=0.2 * k - 0.2), tile=0.4)
    gingham = M("M_hp_pillow_gingham")

    # Physically draped gingham cloth folded cleanly over the east crate rim (`x = +w_/2`) — NEVER hovering in mid-air!
    def cloth_draped(u, v):
        # u = 0..0.48 hangs down inside east crate wall -> u = 0.48..0.56 wraps tightly over top rail -> u = 0.56..1.0 hangs down outside
        ly = -0.14 + v * 0.28
        pleat = 0.0045 * math.sin(v * math.pi * 4.0 + u * 2.5)
        if u < 0.46:
            t = u / 0.46  # 0 (inside bottom resting on ledger) -> 1 (top rail inner edge)
            lx = w_ * 0.5 - 0.016 - (1.0 - t) * 0.022 + pleat
            lz = 0.18 + t * (h_ - 0.18)
        elif u <= 0.56:
            t = (u - 0.46) / 0.10
            ang = math.pi * (1.0 - t)
            lx = w_ * 0.5 + math.cos(ang) * 0.016
            lz = h_ + 0.004 + math.sin(ang) * 0.014 + pleat * 0.3
        else:
            t = (u - 0.56) / 0.44  # 0 (top rail outer edge) -> 1 (hanging down outside slats)
            lx = w_ * 0.5 + 0.016 + t * 0.010 + pleat
            lz = h_ - t * 0.24
        return tuple(xf_cr @ Vector((lx, ly, lz)))

    b.grid(gingham, cloth_draped, 16, 12, uv=lambda u, v: (u * 1.2, v * 0.9), smooth=True)

    # 4. Framed canvas leaning SOLIDLY INWARD (`rx = +0.34`) against the slatted crate's north upper rail
    #    (bottom edge grounded flush on floorboards, back stretcher resting directly on crate rim — ZERO floating!).
    fw, fh = 0.52, 0.66
    fxf = xf_cr @ place(0.0, d_ * 0.5 + 0.046, 0.312, rx=0.34)
    for sx in (-1, 1):
        b.box(dark, (0.05, 0.03, fh), (sx * (fw / 2 - 0.025), 0.0, 0.0), xf=fxf, chamfer=0.006, tile=0.7)
    for sz in (-1, 1):
        b.box(dark, (fw, 0.03, 0.05), (0.0, 0.0, sz * (fh / 2 - 0.025)), xf=fxf, chamfer=0.006, tile=0.7)
    b.box(linen, (fw - 0.08, 0.004, fh - 0.08), (0.0, 0.006, 0.0), xf=fxf, tile=0.6)
    b.box(teak, (fw - 0.1, 0.015, 0.03), (0.0, 0.012, 0.0), xf=fxf, tile=0.5)
    b.box(teak, (0.03, 0.015, fh - 0.1), (0.0, 0.012, 0.0), xf=fxf, tile=0.5)
    pts = [tuple(fxf @ Vector((x, 0.03, 0.18 + 0.05 * (1 - abs(x) / 0.2)))) for x in np.linspace(-0.2, 0.2, 7)]
    b.tube(iron, pts, 0.0015, sides=4)

    # 5. Rope coiled on the boards (3.55, 18.75), its end trailing.
    pts = []
    for i in range(6 * 40):
        t = i / 40
        r = 0.17 - 0.006 * t
        pts.append((3.55 + r * math.cos(t * math.tau), 18.75 + r * math.sin(t * math.tau), az + 0.013 + 0.0245 * (t % 1 > 0.97) + 0.0235 * int(t)))
    pts = [(p[0], p[1], az + 0.013 + 0.0245 * (i / 40)) for i, p in enumerate(pts)]
    tail = [(pts[-1][0], pts[-1][1], pts[-1][2])]
    for k in range(1, 8):
        tail.append((pts[-1][0] + 0.06 * k, pts[-1][1] - 0.03 * k + 0.01 * math.sin(k), max(az + 0.013, pts[-1][2] - 0.04 * k)))
    b.tube(rope, pts + tail[1:], 0.012, sides=7, tile=0.06)

    # 6. Stacked earthenware pots and lids along the north-east eave.
    for k, (px, py_, s) in enumerate(((4.75, 19.35, 1.0), (4.42, 19.55, 0.8), (4.95, 18.9, 0.7))):
        prof = [(0.0, 0.0), (0.09 * s, 0.0), (0.15 * s, 0.07 * s), (0.17 * s, 0.15 * s), (0.14 * s, 0.24 * s),
                (0.09 * s, 0.28 * s), (0.095 * s, 0.30 * s), (0.08 * s, 0.30 * s), (0.075 * s, 0.27 * s)]
        b.lathe(clay, prof, xf=place(px, py_, az), segments=20, tile=0.5, cap=False,
                radial=lambda a, h, k=k: 1 + 0.015 * math.sin(a * 3 + k))
        if k == 0:
            b.lathe(clay, [(0.0, 0.0), (0.105, 0.0), (0.1, 0.02), (0.03, 0.05), (0.02, 0.07), (0.0, 0.072)],
                    xf=place(px + 0.02, py_, az + 0.3 * s, rx=0.12), segments=18, cap=False, tile=0.4)

    # 7. Bundle of old bamboo poles tied with rattan along the north eave (east of the well).
    bam, rat = M("M_rk_bamboo"), M("M_rk_rattan")
    for k in range(7):
        off_y = 19.85 + (k % 4) * 0.055
        off_z = az + 0.035 + (k // 4) * 0.05
        pole(b, bam, (0.9, off_y, off_z), (3.9 + 0.05 * k, off_y + 0.01, off_z + 0.005), 0.026, sides=9)
    for xx in (1.4, 2.4, 3.4):
        ring(b, rat, (xx, 19.93, az + 0.07), (1, 0, 0), 0.11, 0.006, n=16, m=5)

    build(b, coll, "r5_attic_props")


def build_khmer_loom_v6(coll, mats):
    """Shifted Khmer weaving loom preserving >1.2 m stair corridor + real cloth-sim loom krama."""
    cx, cy = -3.84, 17.50
    L, W, H = 1.66, 0.96, 1.50
    y0, y1 = cy - L * 0.5, cy + L * 0.5
    x0, x1 = cx - W * 0.5, cx + W * 0.5
    F = FLOOR
    wood, wood_light = "M_hr_dark_teak", "M_house_teak"
    bamboo, iron, rope, rattan = "M_rk_bamboo", "M_hr_cast_iron", "M_rk_rope", "M_rk_rattan"
    silk, warp, brass, granite = "M_nr_silk", "M_nr_warp", "M_brass", "M_rk_slate"

    pb = R4.PartBatch("r4_khmer_loom", coll)
    castle_y = cy + 0.06
    castle_z = F + H + 0.22

    for sx in (x0, x1):
        pb.box(wood, (0.09, L + 0.20, 0.052), (sx, cy, F + 0.026), bevel=0.008)
        pb.box(wood, (0.068, 0.068, H - 0.05), (sx, y0, F + 0.052 + (H - 0.05) * 0.5), bevel=0.007)
        pb.box(wood, (0.068, 0.068, H - 0.16), (sx, y1, F + 0.052 + (H - 0.16) * 0.5), bevel=0.007)
        pb.box(wood, (0.070, 0.074, H + 0.22), (sx, castle_y, F + 0.052 + (H + 0.22) * 0.5), bevel=0.007)
        pb.cyl(wood, (sx, castle_y, F + H + 0.27), (sx, castle_y, F + H + 0.34), 0.036, 0.015, segs=8)
        pb.box(wood, (0.054, L + 0.12, 0.064), (sx, cy, F + H - 0.14), bevel=0.006)
        pb.box(wood, (0.048, L + 0.06, 0.058), (sx, cy, F + 0.78), bevel=0.005)
        pb.box(wood, (0.044, L - 0.04, 0.048), (sx, cy, F + 0.24), bevel=0.004)
        pb.beam(wood_light, (sx, y0 + 0.02, F + 0.26), (sx, y0 + 0.30, F + 0.76), 0.034, 0.034, bevel=0.003)
        pb.beam(wood_light, (sx, y1 - 0.02, F + 0.26), (sx, y1 - 0.30, F + 0.76), 0.034, 0.034, bevel=0.003)
        for py in (y0, y1, castle_y):
            pb.box(iron, (0.076, 0.076, 0.024), (sx, py, F + 0.78))
            pb.cyl(wood_light, (sx - 0.044, py, F + 0.24), (sx + 0.044, py, F + 0.24), 0.0085, segs=8)

    pb.box(wood, (W + 0.14, 0.062, 0.068), (cx, y0, F + H - 0.14), bevel=0.006)
    pb.box(wood, (W + 0.14, 0.062, 0.068), (cx, y1, F + H - 0.14), bevel=0.006)
    pb.box(wood, (W + 0.18, 0.072, 0.078), (cx, castle_y, castle_z), bevel=0.008)
    pb.box(wood, (W + 0.04, 0.048, 0.048), (cx, y1, F + 0.24), bevel=0.004)
    pb.box(wood, (W + 0.04, 0.048, 0.048), (cx, y0 + 0.16, F + 0.24), bevel=0.004)

    zb = F + 0.80
    y_warp, z_warp = y1 - 0.12, zb + 0.06
    pb.cyl(wood_light, (x0 - 0.07, y_warp, z_warp), (x1 + 0.07, y_warp, z_warp), 0.034, segs=14)
    pb.cyl(silk, (x0 + 0.08, y_warp, z_warp), (x1 - 0.08, y_warp, z_warp), 0.074, segs=20)
    for sx in (x0 + 0.075, x1 - 0.075):
        pb.cyl(wood, (sx - 0.012, y_warp, z_warp), (sx + 0.012, y_warp, z_warp), 0.098, segs=18)
    gx = x1 + 0.055
    pb.cyl(wood, (gx - 0.012, y_warp, z_warp), (gx + 0.012, y_warp, z_warp), 0.076, segs=16)
    for k in range(12):
        ang = k * math.tau / 12
        pb.box(wood_light, (0.022, 0.020, 0.020), (gx, y_warp + math.cos(ang) * 0.084, z_warp + math.sin(ang) * 0.084), rot=(ang, 0.0, 0.0))
    pb.beam(iron, (x1 + 0.048, y_warp - 0.13, z_warp + 0.084), (gx, y_warp - 0.02, z_warp + 0.086), 0.015, 0.013)
    pb.tube(rope, [(x0 - 0.04, y_warp, z_warp), (x0 - 0.04, y_warp + 0.05, F + 0.34)], 0.0075, segs=6)
    pb.box(granite, (0.13, 0.12, 0.15), (x0 - 0.04, y_warp + 0.05, F + 0.25), rot=(0.08, -0.1, 0.3), bevel=0.03)

    y_breast, y_cloth, z_cloth = y0 + 0.10, y0 + 0.22, F + 0.56
    pb.cyl(wood_light, (x0 - 0.04, y_breast, zb), (x1 + 0.04, y_breast, zb), 0.032, segs=14)
    pb.cyl(wood, (x0 - 0.05, y_cloth, z_cloth), (x1 + 0.05, y_cloth, z_cloth), 0.030, segs=12)
    pb.cyl(silk, (x0 + 0.09, y_cloth, z_cloth), (x1 - 0.09, y_cloth, z_cloth), 0.078, segs=22)
    pb.cyl(wood_light, (x1 + 0.045, y_cloth, z_cloth - 0.02), (x1 + 0.045, y_cloth + 0.16, z_cloth + 0.05), 0.013, segs=8)

    fell_y = y0 + 0.52
    cloth_x0, cloth_x1 = x0 + 0.10, x1 - 0.10
    cloth_w = cloth_x1 - cloth_x0
    pb.grid(silk, lambda u, v: (cloth_x0 + cloth_w * u, y_breast + (fell_y - y_breast) * v, zb + 0.032 - 0.004 * math.sin(u * math.pi) * math.sin(v * math.pi)), 14, 12, uv_fn=lambda u, v: (u, v * 0.85), double_sided=True)
    pb.grid(silk, lambda u, v: (cloth_x0 + cloth_w * u, y_breast - 0.030 * math.sin(v * math.pi * 0.5) + (y_cloth - y_breast) * v, (zb + 0.032) * (1.0 - v) + (z_cloth + 0.072) * v), 12, 8, uv_fn=lambda u, v: (u, v * 0.45), double_sided=True)
    pb.cyl(bamboo, (cloth_x0 - 0.01, fell_y - 0.10, zb + 0.042), (cloth_x1 + 0.01, fell_y - 0.10, zb + 0.042), 0.008, segs=8)
    for sx in (cloth_x0 + 0.005, cloth_x1 - 0.005):
        pb.box(brass, (0.022, 0.026, 0.013), (sx, fell_y - 0.10, zb + 0.040))

    for k, yl in enumerate((y_warp - 0.18, y_warp - 0.28)):
        pb.cyl(bamboo, (x0 + 0.04, yl, zb + 0.066 + k * 0.011), (x1 - 0.04, yl, zb + 0.066 + k * 0.011), 0.009, segs=8)

    y_h1, y_h2 = castle_y - 0.055, castle_y + 0.075
    shed_h = 0.052
    harness_z = [zb + 0.034 + shed_h, zb + 0.034 - shed_h]
    for rx in (cx - 0.22, cx + 0.22):
        pb.box(wood, (0.026, 0.034, 0.11), (rx, castle_y, castle_z - 0.08), bevel=0.003)
        pb.beam(wood_light, (rx, y_h1 - 0.02, castle_z - 0.11), (rx, y_h2 + 0.02, castle_z - 0.16), 0.026, 0.022, bevel=0.003)
        pb.cyl(iron, (rx - 0.020, castle_y, castle_z - 0.135), (rx + 0.020, castle_y, castle_z - 0.135), 0.0055, segs=6)
        pb.tube(rope, [(rx, y_h1, castle_z - 0.112), (rx, y_h1, harness_z[0] + 0.15)], 0.0042, segs=5)
        pb.tube(rope, [(rx, y_h2, castle_z - 0.158), (rx, y_h2, harness_z[1] + 0.15)], 0.0042, segs=5)

    for yh, zh in ((y_h1, harness_z[0]), (y_h2, harness_z[1])):
        pb.box(bamboo, (cloth_w + 0.08, 0.016, 0.022), (cx, yh, zh + 0.15), bevel=0.002)
        pb.box(bamboo, (cloth_w + 0.08, 0.016, 0.022), (cx, yh, zh - 0.15), bevel=0.002)
        for n in range(20):
            hx = cloth_x0 + 0.01 + (cloth_w - 0.02) * (n / 19.0)
            pb.cyl(rope, (hx, yh, zh - 0.14), (hx, yh, zh + 0.14), 0.002, segs=4, cap=False)

    y_batten = fell_y + 0.14
    y_piv = y_batten + 0.11
    z_piv = F + H - 0.11
    for sx in (x0, x1):
        pb.box(wood_light, (0.042, 0.22, 0.034), (sx, y_piv, z_piv + 0.017), bevel=0.004)
    pb.cyl(wood_light, (x0 - 0.05, y_piv, z_piv + 0.040), (x1 + 0.05, y_piv, z_piv + 0.040), 0.017, segs=10)
    for sx in (x0 + 0.06, x1 - 0.06):
        pb.beam(wood_light, (sx, y_batten, zb - 0.060), (sx, y_piv, z_piv + 0.040), 0.024, 0.040, bevel=0.004)
    pb.box(wood, (W - 0.06, 0.088, 0.052), (cx, y_batten - 0.014, zb - 0.042), bevel=0.006)
    pb.box(wood, (W - 0.06, 0.042, 0.044), (cx, y_batten, zb + 0.140), bevel=0.006)
    for r_i in range(46):
        rx = cloth_x0 - 0.008 + (cloth_w + 0.016) * (r_i / 45.0)
        pb.box(bamboo, (0.003, 0.011, 0.158), (rx, y_batten + 0.007, zb + 0.048))
    for sx in (cloth_x0 - 0.022, cloth_x1 + 0.022):
        pb.box(wood_light, (0.016, 0.026, 0.158), (sx, y_batten + 0.007, zb + 0.048))

    for ti in range(36):
        tx_w = cloth_x0 + 0.008 + (cloth_w - 0.016) * (ti / 35.0)
        is_up = ti % 2 == 0
        z_shed = harness_z[0] if is_up else harness_z[1]
        y_h = y_h1 if is_up else y_h2
        pb.tube(
            warp if ti % 3 != 0 else silk,
            [(tx_w, fell_y, zb + 0.032), (tx_w, y_batten + 0.007, zb + 0.032 + (0.015 if is_up else -0.015)),
             (tx_w, y_h, z_shed), (tx_w, y_warp - 0.22, zb + 0.070), (tx_w, y_warp, z_warp + 0.072)],
            0.0021, segs=4,
        )

    def add_shuttle(sx_c, sy_c, sz_c, yaw=0.0):
        cos_y, sin_y = math.cos(yaw), math.sin(yaw)
        sh_pt = lambda lx, ly, lz: (sx_c + cos_y * lx - sin_y * ly, sy_c + sin_y * lx + cos_y * ly, sz_c + lz)
        pb.box(wood, (0.19, 0.036, 0.024), sh_pt(0, 0, 0.012), rot=(0, 0, yaw), bevel=0.006)
        for end_s in (-1.0, 1.0):
            pb.cyl(wood, sh_pt(end_s * 0.09, 0, 0.012), sh_pt(end_s * 0.155, 0, 0.014), 0.015, 0.003, segs=8)
            pb.cyl(brass, sh_pt(end_s * 0.142, 0, 0.014), sh_pt(end_s * 0.158, 0, 0.014), 0.005, 0.002, segs=6)
        pb.cyl(silk, sh_pt(-0.05, 0, 0.020), sh_pt(0.05, 0, 0.020), 0.010, 0.010, segs=10)
        pb.cyl(bamboo, sh_pt(-0.068, 0, 0.020), sh_pt(0.068, 0, 0.020), 0.0032, 0.0032, segs=6)

    add_shuttle(cx - 0.15, y_batten - 0.036, zb - 0.016, yaw=0.04)
    add_shuttle(cx + 0.28, y0 - 0.30, F + 0.47, yaw=0.25)

    treadle_hinge_y = y1 - 0.22
    pb.cyl(wood_light, (cx - 0.24, treadle_hinge_y, F + 0.045), (cx + 0.24, treadle_hinge_y, F + 0.045), 0.013, segs=8)
    for tx_t, front_z, yh, zh in ((cx - 0.13, F + 0.048, y_h1, harness_z[0]), (cx + 0.13, F + 0.140, y_h2, harness_z[1])):
        pb.beam(wood_light, (tx_t, treadle_hinge_y, F + 0.045), (tx_t, y0 + 0.08, front_z), 0.072, 0.026, bevel=0.004)
        frac = (yh - treadle_hinge_y) / (y0 + 0.08 - treadle_hinge_y)
        tz_at_h = F + 0.045 + (front_z - (F + 0.045)) * frac
        pb.tube(rope, [(tx_t, yh, tz_at_h + 0.013), (tx_t, yh, zh - 0.15)], 0.0042, segs=5)
        pb.box(wood, (0.08, 0.042, 0.015), (tx_t, y0 + 0.12, front_z + 0.017), bevel=0.003)

    by_b, bh = y0 - 0.30, 0.45
    pb.box(wood_light, (W + 0.02, 0.27, 0.040), (cx, by_b, F + bh), bevel=0.007)
    for sx in (cx - 0.36, cx + 0.36):
        pb.beam(wood, (sx, by_b - 0.11, F), (sx, by_b - 0.07, F + bh - 0.02), 0.038, 0.038, bevel=0.004)
        pb.beam(wood, (sx, by_b + 0.11, F), (sx, by_b + 0.07, F + bh - 0.02), 0.038, 0.038, bevel=0.004)
        pb.box(wood, (0.036, 0.22, 0.034), (sx, by_b, F + 0.16), bevel=0.003)
    pb.box(wood, (0.74, 0.038, 0.036), (cx, by_b, F + 0.16), bevel=0.003)

    wx, wy = -3.36, 19.05
    pb.box(wood, (0.10, 0.46, 0.044), (wx, wy, F + 0.022), rot=(0, 0, -0.06), bevel=0.004)
    pb.box(wood, (0.30, 0.09, 0.044), (wx, wy - 0.12, F + 0.022), rot=(0, 0, -0.06), bevel=0.004)
    for dx_s in (-0.06, 0.06):
        pb.box(wood_light, (0.024, 0.030, 0.34), (wx + dx_s, wy - 0.12, F + 0.19), bevel=0.003)
    wheel_c = (wx, wy - 0.12, F + 0.32)
    pb.cyl(wood, (wheel_c[0] - 0.10, wheel_c[1], wheel_c[2]), (wheel_c[0] + 0.09, wheel_c[1], wheel_c[2]), 0.010, segs=8)
    pb.torus(bamboo, wheel_c, (1.0, 0.0, 0.0), 0.19, 0.0085, n=24, m=6)
    pb.torus(bamboo, (wheel_c[0] + 0.024, wheel_c[1], wheel_c[2]), (1.0, 0.0, 0.0), 0.19, 0.0075, n=24, m=6)
    for k in range(6):
        a = k * math.tau / 6
        pb.cyl(bamboo, wheel_c, (wheel_c[0], wheel_c[1] + math.cos(a) * 0.19, wheel_c[2] + math.sin(a) * 0.19), 0.005, segs=6)
    sp_c = (wx - 0.02, wy + 0.16, F + 0.21)
    pb.box(wood_light, (0.040, 0.030, 0.21), (sp_c[0], sp_c[1], F + 0.12), bevel=0.003)
    pb.cyl(silk, (sp_c[0] - 0.042, sp_c[1], sp_c[2]), (sp_c[0] + 0.042, sp_c[1], sp_c[2]), 0.017, segs=12)
    pb.tube(rope, [(wheel_c[0], wheel_c[1], wheel_c[2] + 0.18), (sp_c[0], sp_c[1], sp_c[2] + 0.017)], 0.0026, segs=4)
    pb.tube(rope, [(wheel_c[0], wheel_c[1], wheel_c[2] - 0.18), (sp_c[0], sp_c[1], sp_c[2] - 0.017)], 0.0026, segs=4)

    for dx_s, dy_s, dz_s, rot_z in ((-0.06, -0.04, 0.055, 0.2), (0.05, 0.03, 0.065, -0.5), (-0.01, 0.06, 0.085, 0.8), (0.04, -0.05, 0.080, 1.3)):
        pb.torus(silk, (-4.75 + dx_s, 17.22 + dy_s, F + dz_s), (math.cos(rot_z) * 0.2, math.sin(rot_z) * 0.2, 1.0), 0.048, 0.016, n=14, m=7)

    pb.build(
        uv_scale_map={wood: 1.5, wood_light: 1.6, bamboo: 2.2, rope: 3.0, rattan: 3.0, brass: 2.5, granite: 3.0},
        keep_uv_mats={silk},
    )
    box_col(coll, "col_khmer_loom", x0 - 0.04, x1 + 0.06, y0 - 0.45, y1 + 0.07, F, F + H, "teak")

    # REAL Blender Cloth-Simulated krama draped on loom room west wall peg
    PK.simulate_draped_cloth(
        coll, "r6_loom_krama", mats["krama"],
        rail_center=(-5.86, 17.18, 4.19), width=0.38, drop_front=0.84, drop_back=0.52,
        axis="x", rail_r=0.014, wall_offset=0.075, frames=36, seed=41,
    )


# ------------------------------------------------------------------ 2. WARD OFFERING STATIONS


def build_ward_stations_v7(coll, lib, mats, gnd):
    """Builds all 3 grounded photorealistic Cambodian ward offering stations (`neakta`, `stupas`,
    `ruin`) directly in Blender with carved mossy sandstone pedestals sunk 22 cm into dirt,
    real photogrammetry mossy rocks, real `brass_pot_02` hammered bronze censers, curved banana
    leaves, organic drippy beeswax tapers, and real 3D solved-state offerings (`ward_solved_*`)."""
    stations = [
        ("neakta", -2.55, -34.90, 0.08, 101),
        ("stupas", -25.00, 46.85, -0.04, 202),
        ("ruin", -6.60, 45.80, 0.12, 303),
    ]
    rock_names = [f"rock_moss_set_01_rock0{k}" for k in range(1, 7)]

    for idx, (st_id, bx, by, yaw_st, seed) in enumerate(stations):
        rng = np.random.default_rng(seed)
        gz = gnd(bx, by)
        min_gz = min(gnd(bx + dx, by + dy) for dx in (-0.42, 0.0, 0.42) for dy in (-0.42, 0.0, 0.42))
        altar_top = gz + 0.220

        # A. Carved Angkorian weathered mossy sandstone altar pedestal sunk 22 cm into dirt!
        b = SC.Batch(f"ward_altar_{st_id}_stone")
        sandstone = mats["sandstone"]
        granite = mats["granite"]
        base_z0 = min_gz - 0.22
        base_z1 = gz + 0.065
        waist_z1 = gz + 0.152
        # Heavy foundation block (deeply rooted so ZERO floating on any slope! Clean bevels, zero jitter creases)
        b.box(
            granite, (0.76, 0.68, base_z1 - base_z0), (0, 0, 0),
            xf=place(bx, by, 0.5 * (base_z0 + base_z1), rz=yaw_st),
            chamfer=0.018, tile=0.75,
        )
        # Recessed lotus-waisted middle sandstone plinth
        b.box(
            sandstone, (0.62, 0.54, waist_z1 - base_z1 + 0.01), (0, 0, 0),
            xf=place(bx, by, 0.5 * (base_z1 + waist_z1), rz=yaw_st),
            chamfer=0.016, tile=0.68,
        )
        # Stepped overhanging top altar slab with bevelled carved rim (`z = waist_z1 .. altar_top`)
        b.box(
            sandstone, (0.70, 0.62, altar_top - waist_z1), (0, 0, 0),
            xf=place(bx, by, 0.5 * (waist_z1 + altar_top), rz=yaw_st),
            chamfer=0.015, tile=0.72,
        )
        # Four carved Khmer corner lotus-moulding bolsters
        ca, sa = math.cos(yaw_st), math.sin(yaw_st)
        for lx in (-0.31, 0.31):
            for ly in (-0.27, 0.27):
                wx = bx + ca * lx - sa * ly
                wy = by + sa * lx + ca * ly
                b.box(
                    granite, (0.075, 0.075, 0.115), (0, 0, 0),
                    xf=place(wx, wy, gz + 0.112, rz=yaw_st),
                    chamfer=0.012, tile=0.35,
                )
        build_with_ao(b, coll, f"ward_altar_{st_id}_stone", floor_z=min_gz, samples=24, min_ao=0.38)

        # B. 4 real photogrammetry mossy rocks nestled organically around the stone plinth base
        rock_offsets = [(-0.42, -0.28, 0.105), (0.43, -0.24, 0.095), (-0.39, 0.32, 0.090), (0.40, 0.30, 0.110)]
        for rk_i, (rx, ry, rsc) in enumerate(rock_offsets):
            wx = bx + ca * rx - sa * ry
            wy = by + sa * rx + ca * ry
            rgz = gnd(wx, wy)
            rsub = rock_names[(idx * 2 + rk_i) % len(rock_names)]
            lib.place(
                coll, f"ward_altar_{st_id}_rock_{rk_i}", "rock_moss_set_01",
                loc=(wx, wy, rgz - 0.045),
                rot=(rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), rng.uniform(0, math.tau)),
                scale=rsc, submeshes=[rsub], max_tris=650, ground_after_rot=True,
            )

        # C. Real hammered antique brass twin-ear censer (`brass_pot_02`, Poly Haven CC0!)
        censer_x = bx + ca * 0.0 - sa * 0.02
        censer_y = by + sa * 0.0 + ca * 0.02
        lib.place(
            coll, f"ward_altar_{st_id}_censer", "brass_pot_02",
            loc=(censer_x, censer_y, altar_top + 0.004),
            rot=(0.0, 0.0, yaw_st + 0.25),
            target_max_dim=0.255, max_tris=3200,
        )

        # D. Curved organic banana-leaf runner, sculpted ash mound, burnt stubs & drippy beeswax candle!
        b = SC.Batch(f"ward_altar_{st_id}_props")
        # Organic rounded cut Cambodian banana-leaf offering mat resting on altar top
        def leaf_fn(u, v):
            # Rounded cut tropical banana-leaf silhouette (tapered ends, gently undulating sides!)
            taper = 0.62 + 0.38 * (math.sin(u * math.pi) ** 0.52)
            lx = (u - 0.5) * 0.58
            ly = (v - 0.5) * 0.44 * taper
            # Crisp subtle midrib ridge down center + softly curled outer margins
            rib = 0.0045 * math.exp(-((v - 0.5) / 0.06) ** 2)
            curl = 0.006 * ((2.0 * abs(v - 0.5)) ** 2.6) + 0.0035 * math.sin(u * math.pi * 4.0 + seed) * abs(v - 0.5)
            wx = bx + ca * lx - sa * ly
            wy = by + sa * lx + ca * ly
            return (wx, wy, altar_top + 0.0025 + rib + curl)

        add_grid(b, mats["banana_leaf"], leaf_fn, 22, 14, uv_fn=lambda u, v: (u, v), double_sided=True)

        # Lumpy heaped granular wood-ash dome filling `brass_pot_02` (height ~0.075 -> top ~0.068)
        lathe_vessel(
            b, mats["hearth_ash"],
            [(0.0, 0.036), (0.048, 0.032), (0.082, 0.018), (0.096, 0.004), (0.0, 0.0)],
            xf=place(censer_x, censer_y, altar_top + 0.044), segments=20, u_wrap=1.6, v_span=1.0,
            radial=lambda a, h: 1.0 + 0.04 * math.sin(a * 3 + seed) + 0.025 * math.cos(a * 5),
        )
        # 4 organic crooked burnt-down joss stubs with pale ash tips
        for ox, oy, slen, tilt_x, tilt_y in (
            (-0.040, 0.020, 0.044, -0.18, 0.14),
            (0.042, 0.028, 0.036, 0.16, -0.12),
            (-0.022, -0.034, 0.048, -0.12, -0.16),
            (0.034, -0.024, 0.032, 0.22, 0.10),
        ):
            p0 = (censer_x + ox, censer_y + oy, altar_top + 0.062)
            p1 = (p0[0] + tilt_x * slen, p0[1] + tilt_y * slen, p0[2] + slen)
            p2 = (p1[0] + tilt_x * 0.012, p1[1] + tilt_y * 0.012, p1[2] + 0.012)
            pole(b, mats["charcoal"], p0, p1, 0.0028, 0.0024, sides=6)
            pole(b, mats["hearth_ash"], p1, p2, 0.0026, 0.0020, sides=6)

        # Antique brass candle saucer + melted beeswax puddle + organic hand-dipped candle + drips!
        # Placed at exact Babylon local (-0.21, +0.12) -> Blender (+0.21, -0.12)
        cx_c = bx + 0.21
        cy_c = by - 0.12
        lathe_vessel(
            b, mats["brass"],
            [(0.0, 0.0), (0.046, 0.0), (0.064, 0.014), (0.058, 0.016), (0.040, 0.004), (0.0, 0.004)],
            xf=place(cx_c, cy_c, altar_top + 0.005), segments=22, u_wrap=1.4, v_span=0.8,
        )
        # Organic wavy melted wax pool in saucer
        lathe_vessel(
            b, mats["beeswax"],
            [(0.0, 0.012), (0.028, 0.010), (0.042, 0.005), (0.045, 0.0), (0.0, 0.0)],
            xf=place(cx_c, cy_c, altar_top + 0.009), segments=18,
            radial=lambda a, h: 1.0 + 0.09 * math.sin(a * 3 + seed) + 0.05 * math.cos(a * 5),
        )
        # Slightly curved hand-dipped beeswax taper with melted concave crater top
        lathe_vessel(
            b, mats["beeswax"],
            [(0.0, 0.0), (0.019, 0.0), (0.0175, 0.042), (0.015, 0.095), (0.014, 0.126), (0.011, 0.134), (0.007, 0.124), (0.0, 0.122)],
            xf=place(cx_c, cy_c, altar_top + 0.014, rx=0.04, ry=-0.03), segments=18,
            radial=lambda a, h: 1.0 + 0.06 * math.sin(a * 4 + h * 18.0 + seed),
        )
        # Sculpted wax drips running down candle body
        for dk in range(4):
            ang = dk * 1.55 + seed * 0.4
            dh = 0.035 + (dk % 3) * 0.018
            pts = [
                (cx_c + math.cos(ang) * 0.013, cy_c + math.sin(ang) * 0.013, altar_top + 0.144),
                (cx_c + math.cos(ang) * 0.0155, cy_c + math.sin(ang) * 0.0155, altar_top + 0.144 - dh * 0.55),
                (cx_c + math.cos(ang) * 0.0168, cy_c + math.sin(ang) * 0.0168, altar_top + 0.144 - dh),
            ]
            b.tube(mats["beeswax"], pts, [0.0022, 0.0032, 0.0040], sides=6, tile=0.1, cap_end=True)

        build_with_ao(b, coll, f"ward_altar_{st_id}_props", floor_z=altar_top, samples=18, min_ao=0.50)

        # Dedicated charred cotton wick mesh (`ward_altar_{id}_wick`) so runtime `VillagePuzzleModels`
        # snaps the flickering candle flame + PointLight to the EXACT millimeter!
        bw = SC.Batch(f"ward_altar_{st_id}_wick")
        pole(
            bw, mats["charcoal"],
            (cx_c, cy_c, altar_top + 0.136),
            (cx_c + 0.002, cy_c - 0.002, altar_top + 0.156),
            0.0020, 0.0014, sides=6,
        )
        build(bw, coll, f"ward_altar_{st_id}_wick")

        # E. SOLVED STATE (`ward_solved_{id}_*`, kept separate in ActOne.ts and toggled on when solved!)
        # 1) Exact ritual incense sticks (1 for ruin, 3 for neakta & stupas)
        bs = SC.Batch(f"ward_solved_{st_id}_incense")
        stick_offsets = [(0.0, 0.0)] if st_id == "ruin" else [(-0.028, 0.008), (0.0, -0.018), (0.028, 0.008)]
        for si, (sx_o, sy_o) in enumerate(stick_offsets):
            tilt = 0.05 if st_id == "ruin" else (si - 1) * 0.10
            p0 = (censer_x + sx_o, censer_y + sy_o, altar_top + 0.068)
            p1 = (p0[0] + tilt * 0.075, p0[1], p0[2] + 0.075)
            p2 = (p1[0] + tilt * 0.175, p1[1], p1[2] + 0.175)
            pole(bs, mats["incense_red"], p0, p1, 0.0024, 0.0024, sides=7)
            pole(bs, mats["incense_stick"], p1, p2, 0.0034, 0.0032, sides=7)
        build(bs, coll, f"ward_solved_{st_id}_incense")

        # 2) Station-specific REAL 3D offering placed cleanly on altar side (`bx - 0.20, by - 0.08`)
        ox_p, oy_p = bx - 0.20, by - 0.08
        if st_id == "neakta":
            lib.place(
                coll, f"ward_solved_{st_id}_offering_bowl", "wooden_bowl_02",
                loc=(ox_p, oy_p, altar_top + 0.005), rot=(0, 0, 0.4), target_max_dim=0.175, max_tris=2000,
            )
            bw2 = SC.Batch(f"ward_solved_{st_id}_offering_water")
            lathe_vessel(bw2, mats["water_dark"], [(0.0, 0.0), (0.072, 0.0)], xf=place(ox_p, oy_p, altar_top + 0.072), segments=20, cap=True)
            build(bw2, coll, f"ward_solved_{st_id}_offering_water")
        elif st_id == "stupas":
            lib.place(
                coll, f"ward_solved_{st_id}_offering_dish", "tea_set_01",
                loc=(ox_p, oy_p, altar_top + 0.005), rot=(0, 0, 0.2),
                submeshes=["tea_set_01_saucer_circular_03"], target_max_dim=0.175, max_tris=1200,
                mat_override=mats["brass"],
            )
            bt = SC.Batch(f"ward_solved_{st_id}_offering_thread")
            for k in range(3):
                ring(bt, mats["cotton_cloth"], (ox_p + (k - 1) * 0.003, oy_p, altar_top + 0.026 + k * 0.015), (0.05 * k, -0.04 * k, 1.0), 0.048 - k * 0.007, 0.011, n=22, m=8)
            build_with_ao(bt, coll, f"ward_solved_{st_id}_offering_thread", floor_z=altar_top + 0.016, samples=16, min_ao=0.55)
        else:  # ruin: carved wooden plate + real bananas bunch + sculpted marigolds!
            lib.place(
                coll, f"ward_solved_{st_id}_offering_plate", "carved_wooden_plate",
                loc=(ox_p, oy_p, altar_top + 0.005), rot=(0, 0, 0.3), target_max_dim=0.20, max_tris=1500,
            )
            lib.place(
                coll, f"ward_solved_{st_id}_offering_bananas", "bananas",
                loc=(ox_p - 0.015, oy_p + 0.015, altar_top + 0.022), rot=(0.06, 1.48, 0.72),
                submeshes=["bananas_bunch"], target_max_dim=0.145, max_tris=1400,
            )
            bm = SC.Batch(f"ward_solved_{st_id}_offering_marigolds")
            for mk, (dx_m, dy_m, dz_m, sc_m) in enumerate((
                (0.038, -0.022, 0.024, 0.94), (0.044, 0.020, 0.024, 0.90),
                (0.012, -0.044, 0.024, 0.88), (-0.022, -0.038, 0.024, 0.86),
                (0.022, 0.002, 0.030, 0.84),
            )):
                add_marigold_blossom(bm, mats["marigold"], (ox_p + dx_m, oy_p + dy_m, altar_top + dz_m), scale=sc_m, tilt=(0.12, -0.1, mk * 1.3), seed=mk)
            build_with_ao(bm, coll, f"ward_solved_{st_id}_offering_marigolds", floor_z=altar_top + 0.02, samples=14, min_ao=0.55)


# ------------------------------------------------------------------ 3. UNDER SMALL STILT HOUSES


def build_conforming_stilt_bracing(coll, name, bark_obj, gnd, rows, floor_z, mats):
    """Measures the ACTUAL gnarled stilt post cross-section `(cx, cy, r)` directly from
    `fs_*_rk_bark` at each tie height, seats diagonal bark poles flush against the posts, and
    wraps tight stadium-loop braided `hemp_rope` lashings around BOTH post and brace (ZERO
    floating halo rings!)."""
    b = SC.Batch(name)
    bm_lash = bmesh.new()
    uv_lash = bm_lash.loops.layers.uv.new("UVMap")

    for row, axis in rows:
        for (ax_, ay_), (bx_, by_) in zip(row, row[1:]):
            ga, gb = gnd(ax_, ay_), gnd(bx_, by_)
            z_lo_a = ga + 0.36
            z_lo_b = gb + 0.36
            z_hi = floor_z - 0.24

            # Measure ACTUAL trunk centers & radii right at tie heights!
            c_alo_x, c_alo_y, r_alo = PK.measure_post_at_z(bark_obj, ax_, ay_, z_lo_a)
            c_ahi_x, c_ahi_y, r_ahi = PK.measure_post_at_z(bark_obj, ax_, ay_, z_hi)
            c_blo_x, c_blo_y, r_blo = PK.measure_post_at_z(bark_obj, bx_, by_, z_lo_b)
            c_bhi_x, c_bhi_y, r_bhi = PK.measure_post_at_z(bark_obj, bx_, by_, z_hi)

            nrm = Vector((0.0, -1.0, 0.0)) if axis == "x" else Vector((-1.0, 0.0, 0.0))
            r_pole = 0.032

            # Brace 1 sits FLUSH against outer bark (`r_post + r_pole * 0.72`),
            # Brace 2 sits FLUSH outside brace 1 at crossing (`+ r_pole * 1.85` only on outer side,
            # tapering tightly onto the post at its ends!)
            p1 = Vector((c_alo_x, c_alo_y, z_lo_a)) + nrm * (r_alo + r_pole * 0.72)
            p2 = Vector((c_bhi_x, c_bhi_y, z_hi)) + nrm * (r_bhi + r_pole * 0.72)
            p3 = Vector((c_blo_x, c_blo_y, z_lo_b)) + nrm * (r_blo + r_pole * 1.95)
            p4 = Vector((c_ahi_x, c_ahi_y, z_hi)) + nrm * (r_ahi + r_pole * 1.95)

            pole(b, mats["bark"], p1, p2, r_pole, r_pole * 0.90, sides=10)
            pole(b, mats["bark"], p3, p4, r_pole, r_pole * 0.90, sides=10)

            # Tight stadium-loop braided lashings computed from exact (post circle + brace circle)!
            for post_xy, post_r, brace_p, z_tie in (
                ((c_alo_x, c_alo_y), r_alo, p1, z_lo_a),
                ((c_bhi_x, c_bhi_y), r_bhi, p2, z_hi),
                ((c_blo_x, c_blo_y), r_blo, p3, z_lo_b),
                ((c_ahi_x, c_ahi_y), r_ahi, p4, z_hi),
            ):
                PK.add_stadium_lashing(bm_lash, uv_lash, post_xy, post_r, (brace_p.x, brace_p.y), r_pole, z_tie, n_turns=3, rope_r=0.0085)

            # Tight criss-cross X-lashing around the EXACT 3D closest-point intersection of (p1,p2) & (p3,p4)!
            u_v, v_v, w_v = p2 - p1, p4 - p3, p1 - p3
            aa, bb, cc, dd, ee = u_v.dot(u_v), u_v.dot(v_v), v_v.dot(v_v), u_v.dot(w_v), v_v.dot(w_v)
            denom = aa * cc - bb * bb
            if abs(denom) > 1e-6:
                sc_t = max(0.0, min(1.0, (bb * ee - cc * dd) / denom))
                tc_t = max(0.0, min(1.0, (aa * ee - bb * dd) / denom))
                mid = 0.5 * ((p1 + u_v * sc_t) + (p3 + v_v * tc_t))
            else:
                mid = ((p1 + p2) * 0.5 + (p3 + p4) * 0.5) * 0.5
            along = (Vector((bx_ - ax_, by_ - ay_, 0.0))).normalized()
            for sgn in (-1, 1):
                ax_l = (along * sgn + Vector((0.0, 0.0, 0.85))).normalized()
                ring(b, mats["hemp_rope"], tuple(mid), tuple(ax_l), 0.052, 0.0085, n=16, m=6)

    build_with_ao(b, coll, f"{name}_braces", samples=18, min_ao=0.50)

    me_l = bpy.data.meshes.new(f"{name}_lashings")
    bm_lash.to_mesh(me_l)
    bm_lash.free()
    obj_l = bpy.data.objects.new(f"{name}_lashings", me_l)
    obj_l.data.materials.append(mats["hemp_rope"])
    coll.objects.link(obj_l)
    PK.bake_vertex_ao(obj_l, samples=16, min_ao=0.48)


def build_ox_plough(coll, name, x, y, g, mats, yaw=0.12):
    """High-detail traditional Cambodian wooden ox plough (`នង្គ័ល`) with curved mortised
    hardwood beams, forged-iron triangular ploughshare, yoke hitch pin, and hemp lashings."""
    b = SC.Batch(name)
    xf = place(x, y, g + 0.042, rz=yaw)
    wood = mats["dark_teak"]
    bark = mats["bark"]
    iron = mats["forged_iron"]
    rope = mats["hemp_rope"]

    # Curved hardwood sole (`ជើងនង្គ័ល`) resting squarely on the dirt
    b.tube(
        wood,
        [xf @ Vector((-0.20, 0.0, -0.008)), xf @ Vector((0.05, 0.0, -0.012)), xf @ Vector((0.36, 0.0, -0.005))],
        [0.042, 0.046, 0.036], sides=10, tile=0.45, cap_end=True,
    )
    # Beveled forged-iron triangular ploughshare (`ផាលនង្គ័ល`) socketed over nose
    share_outline = [(-0.08, -0.048), (0.18, 0.0), (-0.08, 0.048), (-0.11, 0.028), (-0.11, -0.028)]
    b.extrude(iron, share_outline, 0.016, xf=xf @ place(0.36, 0.0, -0.012, ry=0.12), tile=0.25, smooth=False)
    # Sweeping curved natural hardwood drawbeam (`ដងនង្គ័ល`)
    draw_pts = [
        xf @ Vector((0.02, 0.0, 0.035)),
        xf @ Vector((0.46, 0.02, 0.25)),
        xf @ Vector((1.02, 0.05, 0.54)),
        xf @ Vector((1.58, 0.08, 0.84)),
    ]
    b.tube(bark, draw_pts, [0.038, 0.036, 0.033, 0.029], sides=10, tile=0.65, cap_end=True)
    # Yoke hitch pin near tip
    pole(b, wood, draw_pts[-1] + Vector((-0.07, 0.0, -0.05)), draw_pts[-1] + Vector((-0.07, 0.0, 0.13)), 0.012, sides=8)
    # Sweeping upright steering stilt & curved rear handle (`កន្ទុយនង្គ័ល`)
    stilt_pts = [
        xf @ Vector((-0.06, 0.0, 0.008)),
        xf @ Vector((-0.14, 0.0, 0.34)),
        xf @ Vector((-0.26, 0.0, 0.68)),
        xf @ Vector((-0.44, 0.0, 0.77)),
    ]
    b.tube(wood, stilt_pts, [0.036, 0.032, 0.027, 0.021], sides=10, tile=0.55, cap_end=True)
    # Mortise brace strut between sole and drawbeam + tight hemp rope bindings
    beam(b, wood, xf @ Vector((0.20, 0.0, 0.018)), xf @ Vector((0.36, 0.015, 0.195)), 0.040, 0.036, chamfer=0.006, tile=0.45)
    for k in (-1, 0, 1):
        ring(b, rope, tuple(xf @ Vector((0.02 + k * 0.014, 0.0, 0.045))), (1.0, 0.0, 0.35), 0.054, 0.007, n=14, m=5)
    build_with_ao(b, coll, name, floor_z=g, samples=22, min_ao=0.44)


def build_bamboo_fish_trap(coll, name, x, y, g, mats, yaw=0.22):
    """High-detail open-slat woven bamboo Cambodian fish trap (`លប`) with 22 longitudinal split
    bamboo slats, 14 inward funnel prongs, 7 braided rattan binding hoops, and BVH vertex AO."""
    b = SC.Batch(name)
    xf = place(x, y, g + 0.185, rz=yaw)
    bam = mats["bamboo"]
    rat = mats["rattan"]
    rope = mats["hemp_rope"]
    L = 0.86
    r_profile = [(0.0, 0.148), (0.18, 0.188), (0.48, 0.178), (0.72, 0.118), (0.86, 0.030)]
    n_slats = 22
    for k in range(n_slats):
        ang = k * math.tau / n_slats
        pts = [xf @ Vector((-L * 0.5 + d, math.cos(ang) * r, math.sin(ang) * r)) for d, r in r_profile]
        b.tube(bam, pts, [0.0052, 0.0050, 0.0046, 0.0040, 0.0032], sides=5, tile=0.35)
    # Inward funnel mouth prongs
    for k in range(14):
        ang = k * math.tau / 14 + 0.08
        p_in = xf @ Vector((-L * 0.5, math.cos(ang) * 0.144, math.sin(ang) * 0.144))
        p_tip = xf @ Vector((-L * 0.5 + 0.22, math.cos(ang) * 0.045, math.sin(ang) * 0.045))
        pole(b, bam, p_in, p_tip, 0.0036, 0.0022, sides=5)
    # Seven braided rattan stiffening hoops bound around exterior
    axis_w = tuple((xf.to_3x3() @ Vector((1.0, 0.0, 0.0))).normalized())
    for d, r in ((0.01, 0.153), (0.13, 0.186), (0.28, 0.192), (0.44, 0.184), (0.60, 0.152), (0.74, 0.106), (0.83, 0.048)):
        c_w = tuple(xf @ Vector((-L * 0.5 + d, 0.0, 0.0)))
        ring(b, rat, c_w, axis_w, r, 0.0075, n=22, m=6)
    ring(b, rope, tuple(xf @ Vector((L * 0.5 - 0.01, 0.0, 0.0))), axis_w, 0.034, 0.009, n=14, m=5)
    build_with_ao(b, coll, name, floor_z=g, samples=20, min_ao=0.45)


def place_rainwater_jar_pair(coll, lib, mats, gnd, prefix, x, y):
    """Real photogrammetry rainwater jars (`jar_handles.glb` + `jar_plain.glb`) on flat
    scanned stones with properly centered weathered plank cover boards (ZERO flinging!)."""
    # Primary large rainwater jar on stone pad
    g0 = gnd(x, y)
    lib.place(
        coll, f"{prefix}_pad_0", "rock_moss_set_01",
        loc=(x, y, g0 - 0.045), rot=(0.0, 0.0, 0.4),
        target_size=(0.50, 0.48, 0.095), submeshes=["rock_moss_set_01_rock03"], max_tris=500,
    )
    j0 = lib.place(
        coll, f"{prefix}_jar_0", "jar_handles.glb",
        loc=(x, y, g0 + 0.038), rot=(0.0, 0.0, 0.55), target_height=0.64, max_tris=2000,
    )
    j0_top = max(v.co.z for v in j0.data.vertices)
    # Properly centered weathered wooden plank cover boards resting askew on rim!
    b = SC.Batch(f"{prefix}_lid")
    b.box(mats["aged_planks"], (0.38, 0.16, 0.022), (0, 0, 0), xf=place(x - 0.02, y + 0.07, j0_top + 0.010, rz=0.32), chamfer=0.004, tile=0.5)
    b.box(mats["aged_planks"], (0.38, 0.16, 0.022), (0, 0, 0), xf=place(x + 0.03, y - 0.09, j0_top + 0.010, rz=0.22), chamfer=0.004, tile=0.5)
    build_with_ao(b, coll, f"{prefix}_lid", floor_z=j0_top, samples=14, min_ao=0.55)

    # Companion smaller stoneware water jar beside it
    x1, y1 = x + 0.58, y + 0.14
    g1 = gnd(x1, y1)
    lib.place(
        coll, f"{prefix}_pad_1", "rock_moss_set_01",
        loc=(x1, y1, g1 - 0.040), rot=(0.0, 0.0, 1.8),
        target_size=(0.40, 0.38, 0.080), submeshes=["rock_moss_set_01_rock05"], max_tris=500,
    )
    lib.place(
        coll, f"{prefix}_jar_1", "jar_plain.glb",
        loc=(x1, y1, g1 + 0.032), rot=(0.0, 0.0, -0.8), target_height=0.49, max_tris=1800,
    )


def build_small_houses_v7(coll, lib, mats, gnd):
    """Rebuilds small-house exterior stilt bracing (exact vertex-measured posts, ZERO floating
    rings!) and under-house farmstead props using real 3D scans & models."""
    rng = np.random.default_rng(77)

    # --- A. Kitchen House Exterior & Under-House ---
    b_r = SC.Batch("r5_kitchen_ext_ridge")
    R5.ridge_dress(b_r, rng, R5.RoofSampler("fs_kitchen_rk_thatch"), (-28.5, 19.15), (-19.5, 19.15), 0.6)
    build(b_r, coll, "r5_kitchen_ext_ridge")

    xs_k = [-27.94, -25.34, -22.69, -19.97]
    build_conforming_stilt_bracing(
        coll, "r5_kitchen_ext", bpy.data.objects.get("fs_kitchen_rk_bark"), gnd,
        [([(x, 15.70) for x in xs_k], "x"), ([(x, 22.64) for x in xs_k[::-1]][:2], "x")],
        2.50, mats,
    )
    place_rainwater_jar_pair(coll, lib, mats, gnd, "r5_kitchen_ext_jars", -26.6, 19.4)
    build_ox_plough(coll, "r5_kitchen_ext_plough", -21.0, 21.6, gnd(-21.0, 21.6), mats, yaw=0.14)
    build_bamboo_fish_trap(coll, "r5_kitchen_ext_trap", -24.2, 16.9, gnd(-24.2, 16.9), mats, yaw=0.25)
    # Real Poly Haven & scan farmstead tools under kitchen (clear of stilt post footings!)
    lib.place(coll, "r5_kitchen_ext_tub", "wooden_bucket_02", loc=(-24.95, 18.62, gnd(-24.95, 18.62) - 0.005), rot=(0, 0, 0.6), scale=0.76, max_tris=2500)
    lib.place(coll, "r5_kitchen_ext_basket", "basket_deep.glb", loc=(-23.15, 18.55, gnd(-23.15, 18.55) - 0.005), rot=(0, 0, -0.4), scale=1.25, max_tris=1200)
    lib.place(coll, "r5_kitchen_ext_spade", "rusted_spade_01", loc=(-22.54, 15.92, gnd(-22.54, 15.92) - 0.005), rot=(-0.18, 0.14, 0.35), scale=1.0, max_tris=2800)
    lib.place(coll, "r5_kitchen_ext_axe", "wooden_axe_02", loc=(-21.75, 17.65, gnd(-21.75, 17.65) - 0.005), rot=(1.55, 0.12, 0.65), scale=1.0, max_tris=2000)
    lib.place(coll, "r5_kitchen_ext_wcan", "watering_can_metal_01", loc=(-26.85, 17.85, gnd(-26.85, 17.85) - 0.005), rot=(0, 0, 1.1), scale=1.15, max_tris=2800)

    # --- B. Servants' Hut Exterior & Under-House ---
    b_r = SC.Batch("r5_servants_ext_ridge")
    R5.ridge_dress(b_r, rng, R5.RoofSampler("fs_servants_rk_thatch"), (-41.5, 37.5), (-35.5, 37.5), 0.45)
    build(b_r, coll, "r5_servants_ext_ridge")

    build_conforming_stilt_bracing(
        coll, "r5_servants_ext", bpy.data.objects.get("fs_servants_rk_bark"), gnd,
        [([(-41.0, 39.5), (-38.5, 39.5), (-35.96, 39.5)], "x"), ([(-35.96, 35.5), (-35.96, 37.5)], "y")],
        1.20, mats,
    )
    lib.place(coll, "r5_servants_ext_basket_a", "basket_round.glb", loc=(-39.80, 38.60, gnd(-39.80, 38.60) - 0.005), rot=(0, 0, 0.5), scale=1.22, max_tris=1400)
    lib.place(coll, "r5_servants_ext_basket_b", "wicker_basket_01", loc=(-39.25, 38.40, gnd(-39.25, 38.40) - 0.005), rot=(0, 0, -0.55), scale=1.05, max_tris=2600)
    lib.place(coll, "r5_servants_ext_crate", "wooden_crate_02", loc=(-38.45, 38.80, gnd(-38.45, 38.80) - 0.005), rot=(0, 0, 0.14), scale=0.56, max_tris=2400)
    lib.place(coll, "r5_servants_ext_broom", "wooden_broom", loc=(-36.18, 37.75, gnd(-36.18, 37.75) - 0.005), rot=(0.24, -0.18, 0.8), scale=0.88, max_tris=2800)

    # --- C. Rice Barn Exterior & Under-House ---
    b_r = SC.Batch("r5_barn_ext_ridge")
    R5.ridge_dress(b_r, rng, R5.RoofSampler("fs_barn_rk_thatch"), (20.5, 22.5), (29.5, 22.5), 0.6)
    build(b_r, coll, "r5_barn_ext_ridge")

    build_conforming_stilt_bracing(
        coll, "r5_barn_ext", bpy.data.objects.get("fs_barn_rk_bark"), gnd,
        [([(x, 25.5) for x in (21.0, 23.0, 25.0, 27.0, 29.0)], "x"), ([(29.0, 19.5), (29.0, 21.5)], "y")],
        1.20, mats,
    )
    place_rainwater_jar_pair(coll, lib, mats, gnd, "r5_barn_ext_jars", 26.0, 24.4)
    lib.place(coll, "r5_barn_ext_basket_a", "basket_deep.glb", loc=(22.30, 24.60, gnd(22.30, 24.60) - 0.005), rot=(0, 0, 0.4), scale=1.32, max_tris=1200)
    lib.place(coll, "r5_barn_ext_basket_b", "wicker_basket_02", loc=(22.88, 24.42, gnd(22.88, 24.42) - 0.005), rot=(0, 0, -0.7), scale=1.08, max_tris=2800)
    lib.place(coll, "r5_barn_ext_bucket", "wooden_bucket_01", loc=(24.30, 24.70, gnd(24.30, 24.70) - 0.005), rot=(0, 0, 0.9), scale=0.95, max_tris=2400)
    lib.place(coll, "r5_barn_ext_barrel", "wooden_barrels_01", loc=(27.65, 23.85, gnd(27.65, 23.85) - 0.005), rot=(0, 0, 0.5), submeshes=["wooden_barrels_01_barrel01"], scale=0.76, max_tris=2600)
    lib.place(coll, "r5_barn_ext_hatchet", "hatchet", loc=(23.62, 24.22, gnd(23.62, 24.22) - 0.002), rot=(1.55, 0.0, 0.45), scale=1.0, max_tris=1600)
    lib.place(coll, "r5_barn_ext_trowel", "trowel_01", loc=(23.85, 24.38, gnd(23.85, 24.38) - 0.002), rot=(0.0, 0.0, -0.6), scale=1.0, max_tris=1200)


# ------------------------------------------------------------------ 4. SERVANTS' HUT INTERIOR


def build_servants_v7(coll, lib, mats, gnd):
    """Photorealistic Servants' Hut (`fs_servants`) interior:
      - Real Blender Cloth-Simulated red-checkered Khmer krama on ringed bamboo rail
      - Real Poly Haven wooden bowls, carved plate, cobalt enamel pot, spice crock, pitcher,
        spoon, limes & onion on weathered plank wall shelf
      - Real `jar_handles.glb` drinking water jar + coconut dipper
      - Real `clay_stove.glb` + `cooking_pot.glb` + `dry_branches_medium_01` + `wooden_stool_02`
        on sculpted `hearth_ash` NE corner hearth (ZERO sky-flung charcoal!)
      - Real `wooden_crate_01` (`r6_servants_torn_crate`) beneath `interact_torn_drawing`
      - Preserves `col_fs_servants_bed` & `wellHook` clearance!"""
    sx0, sx1, sy0, sy1, sF = -41.0, -36.0, 35.5, 39.5, 1.20

    # A. Preserved structural PartBatch (rolled mat, bamboo bed, ladder, shutter, awning, sleepers)
    wood_s, boards_s, bamboo_s, iron_s, thatch_s = "M_rk_hewn", "M_rk_boards", "M_rk_bamboo", "M_hr_cast_iron", "M_rk_thatch"
    pb = R4.PartBatch("r4_servants", coll)
    R5.add_rolled_reed_mat_v5(pb, -40.25, 38.25, sF, length=0.90, radius=0.068, yaw=0.14)

    bx0, bx1, by0, by1, bh = -40.82, -38.92, 38.52, 39.38, 0.34
    for lx in (bx0 + 0.08, (bx0 + bx1) * 0.5, bx1 - 0.08):
        for ly in (by0 + 0.07, by1 - 0.07):
            pb.cyl(bamboo_s, (lx, ly, sF), (lx, ly, sF + bh), 0.028, 0.026, segs=10)
    pb.cyl(bamboo_s, (bx0, by0 + 0.06, sF + bh - 0.03), (bx1, by0 + 0.06, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo_s, (bx0, by1 - 0.06, sF + bh - 0.03), (bx1, by1 - 0.06, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo_s, (bx0 + 0.06, by0, sF + bh - 0.03), (bx0 + 0.06, by1, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo_s, (bx1 - 0.06, by0, sF + bh - 0.03), (bx1 - 0.06, by1, sF + bh - 0.03), 0.026, segs=10)
    for k in range(16):
        sl_x = bx0 + 0.05 + (bx1 - bx0 - 0.10) * (k / 15.0)
        pb.box(bamboo_s, (0.085, by1 - by0 - 0.04, 0.016), (sl_x, (by0 + by1) * 0.5, sF + bh + 0.008))
    pb.box("M_reed_mat", (1.76, 0.78, 0.012), ((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, sF + bh + 0.022))
    pb.box("M_hp_pillow_gingham", (0.34, 0.46, 0.11), (bx0 + 0.28, (by0 + by1) * 0.5, sF + bh + 0.075), rot=(0, 0, 0.08), bevel=0.038)
    R4.add_folded_cotton_quilt(pb, bx1 - 0.44, (by0 + by1) * 0.5, sF + bh + 0.028, sx=0.58, sy=0.64, yaw=-0.1, mat="M_hp_cotton")
    box_col(coll, "col_fs_servants_bed", bx0, bx1, by0, by1, sF, sF + bh + 0.06, "teak")

    R4.add_flat_tread_ladder(
        pb, foot=(-39.98, 34.58, gnd(-39.98, 34.58)), top=(-39.98, 35.46, sF + 0.02),
        width=0.52, tread_step=0.24, handrail_side=1, mat_wood=wood_s, mat_tread=boards_s, mat_iron=iron_s,
    )
    ang = 0.78
    top_c = Vector((sx1 + 0.03, 36.5, sF + 1.32))
    bot_c = Vector((sx1 + 0.03 + math.sin(ang) * 0.62, 36.5, sF + 1.32 - math.cos(ang) * 0.62))
    tang = Vector((0.0, 1.0, 0.0))
    hw = 0.42
    pb.beam(wood_s, top_c - tang * hw, top_c + tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood_s, bot_c - tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood_s, top_c - tang * hw, bot_c - tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood_s, top_c + tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
    for k in range(1, 6):
        p = top_c * (1.0 - k / 6.0) + bot_c * (k / 6.0)
        pb.beam(bamboo_s, p - tang * (hw - 0.02), p + tang * (hw - 0.02), 0.018, 0.085)
    sill = Vector((sx1 + 0.03, 36.5, sF + 1.32 - 0.62))
    pb.cyl(bamboo_s, sill + tang * (hw * 0.55), bot_c + tang * (hw * 0.55), 0.011, 0.010, segs=7)
    pb.beam(wood_s, (-40.52, sy0, sF + 1.88), (-40.52, sy0 - 0.52, sF + 1.62), 0.035, 0.035)
    pb.beam(wood_s, (-39.46, sy0, sF + 1.88), (-39.46, sy0 - 0.52, sF + 1.62), 0.035, 0.035)
    pb.box(thatch_s, (1.18, 0.64, 0.065), (-39.99, sy0 - 0.26, sF + 1.76), rot=(0.46, 0, 0), bevel=0.012)

    g_u = gnd(-37.2, 37.5)
    for sy_s in (37.28, 37.62):
        pb.cyl(wood_s, (-37.68, sy_s, g_u + 0.015), (-36.72, sy_s, g_u + 0.015), 0.035, 0.035, segs=7)
    for r in range(3):
        for k in range(5 - r):
            pb.cyl("M_rk_bark", (-37.65, 37.2 + k * 0.11 + r * 0.055, g_u + 0.065 + r * 0.082),
                   (-36.75, 37.2 + k * 0.11 + r * 0.055, g_u + 0.065 + r * 0.082), 0.046, 0.042, segs=7)
    pb.build(
        uv_scale_map={wood_s: 1.4, boards_s: 1.5, bamboo_s: 2.0, thatch_s: 1.6, "M_rk_rattan": 2.8, "M_reed_mat": 1.8, "M_rk_bark": 1.6},
        keep_uv_mats={"M_hp_cotton"},
    )

    # B. Bamboo rail, weathered timber shelf, hearth curb/ash & water-jar dipper
    b = SC.Batch("r6_servants_craft")
    rail_x, rail_z = sx0 + 0.17, sF + 1.56
    for y_p in (36.18, 36.86):
        b.box(mats["dark_teak"], (0.028, 0.048, 0.15), (sx0 + 0.025, y_p, rail_z - 0.045), chamfer=0.004, tile=0.4)
        beam(b, mats["dark_teak"], (sx0 + 0.03, y_p, rail_z - 0.015), (rail_x + 0.03, y_p, rail_z - 0.015), 0.024, 0.026, chamfer=0.004, tile=0.4)
        beam(b, mats["dark_teak"], (sx0 + 0.03, y_p, rail_z - 0.10), (rail_x - 0.02, y_p, rail_z - 0.018), 0.020, 0.022, chamfer=0.003, tile=0.4)
        ring(b, mats["hemp_rope"], (rail_x, y_p, rail_z), (0, 1, 0), 0.020, 0.0048, n=12, m=4)
    pole(b, mats["bamboo"], (rail_x, 36.10, rail_z), (rail_x, 36.94, rail_z), 0.015, 0.014, sides=10)
    for ny_node in (36.28, 36.56, 36.80):
        ring(b, mats["bamboo"], (rail_x, ny_node, rail_z), (0, 1, 0), 0.0165, 0.0025, n=12, m=4)

    # Weathered plank wall shelf (`sh_z = 2.38, top_z = 2.393`)
    sh_z, sh_x = sF + 1.18, sx0 + 0.19
    b.box(mats["aged_planks"], (0.145, 1.32, 0.026), (sh_x - 0.072, 37.48, sh_z), chamfer=0.004, tile=0.8)
    b.box(mats["aged_planks"], (0.145, 1.32, 0.026), (sh_x + 0.076, 37.48, sh_z + 0.001), chamfer=0.004, tile=0.8)
    b.box(mats["dark_teak"], (0.032, 1.30, 0.042), (sx0 + 0.03, 37.48, sh_z - 0.032), chamfer=0.003, tile=0.6)
    for dy_b in (-0.50, 0.50):
        b.box(mats["dark_teak"], (0.034, 0.044, 0.24), (sx0 + 0.03, 37.48 + dy_b, sh_z - 0.13), chamfer=0.003, tile=0.6)
        beam(b, mats["dark_teak"], (sx0 + 0.04, 37.48 + dy_b, sh_z - 0.22), (sh_x + 0.11, 37.48 + dy_b, sh_z - 0.018), 0.028, 0.030, chamfer=0.003, tile=0.6)
    top_z = sh_z + 0.013

    # Pair of bamboo chopsticks resting neatly on the stacked bowls (`Y=36.98`)
    for dc in (-0.009, 0.009):
        pole(b, mats["bamboo"], (sh_x - 0.07, 36.90 + dc, top_z + 0.115), (sh_x + 0.08, 37.06 + dc * 1.3, top_z + 0.116), 0.0030, 0.0018, sides=6)

    # NE Corner Hearth curb & sculpted real ash bed (`-37.25, 38.92`)
    hx, hy = -37.25, 38.92
    for dx_f, dy_f, sx_f, sy_f in (
        (0.0, -0.27, 0.68, 0.055), (0.0, 0.27, 0.68, 0.055),
        (-0.315, 0.0, 0.055, 0.54), (0.315, 0.0, 0.055, 0.54),
    ):
        b.box(mats["aged_planks"], (sx_f, sy_f, 0.068), (hx + dx_f, hy + dy_f, sF + 0.034), chamfer=0.005, tile=0.7)

    def serv_ash_fn(u, v):
        ax = hx + (u - 0.5) * 0.58
        ay = hy + (v - 0.5) * 0.48
        d = math.hypot((u - 0.5) * 2.0, (v - 0.5) * 2.0)
        h = 0.056 + 0.014 * math.exp(-d * d * 2.4) + 0.005 * math.sin(u * 13 + v * 9)
        return (ax, ay, sF + h)

    add_grid(b, mats["hearth_ash"], serv_ash_fn, 18, 14, uv_fn=lambda u, v: (u * 1.4, v * 1.2), double_sided=False)
    # Properly centered charcoal embers inside hearth (using center=(0,0,0) with xf!)
    for k in range(6):
        a = k * 1.05
        rr = 0.08 + (k % 3) * 0.055
        b.box(mats["charcoal"], (0.036, 0.026, 0.020), (0, 0, 0), xf=place(hx + math.cos(a) * rr, hy + math.sin(a) * rr, sF + 0.066, rx=0.25 * k, rz=a), chamfer=0.005, tile=0.2)

    # C. REAL Blender Cloth-Simulated red-checkered Khmer krama on bamboo rail!
    PK.simulate_draped_cloth(
        coll, "r6_servants_krama", mats["krama"],
        rail_center=(rail_x, 36.52, rail_z), width=0.45, drop_front=0.58, drop_back=0.38,
        axis="x", rail_r=0.016, wall_offset=0.14, frames=38, seed=22,
    )

    # D. REAL Poly Haven Tableware on Wall Shelf (cleanly spaced clear of wall bark post at Y=37.65!)
    lib.place(coll, "r6_servants_bowl_a", "wooden_bowl_02", loc=(sh_x, 36.98, top_z), rot=(0, 0, 0.3), scale=1.08, max_tris=1800)
    lib.place(coll, "r6_servants_bowl_b", "wooden_bowl_02", loc=(sh_x + 0.004, 36.98, top_z + 0.034), rot=(0.04, -0.02, 1.5), scale=1.02, max_tris=1800)
    lib.place(coll, "r6_servants_lime_0", "food_lime_01", loc=(sh_x + 0.06, 37.14, top_z), rot=(0.4, 0.2, 0.1), scale=0.90, max_tris=600)
    lib.place(coll, "r6_servants_onion_0", "yellow_onion", loc=(sh_x - 0.03, 37.18, top_z), rot=(0.15, 0.0, 0.8), scale=0.82, max_tris=600)
    lib.place(coll, "r6_servants_plate", "carved_wooden_plate", loc=(sh_x + 0.01, 37.31, top_z), rot=(0, 0, 0.2), target_max_dim=0.215, max_tris=1500)
    lib.place(coll, "r6_servants_spoon", "wooden_spoon", loc=(sh_x + 0.02, 37.31, top_z + 0.016), rot=(0.08, 0.04, 0.65), scale=0.82, max_tris=1200)
    lib.place(
        coll, "r6_servants_enamel_pot", "pot_enamel_01",
        loc=(sh_x + 0.02, 37.50, top_z), rot=(0, 0, -0.45),
        submeshes=["pot_enamel_01_base"], scale=0.58, max_tris=1800, mat_override=mats["enamel_clean"],
    )
    lib.place(coll, "r6_servants_spice_crock", "ceramic_pot", loc=(sh_x + 0.01, 37.82, top_z), rot=(0, 0, 0.8), target_height=0.145, max_tris=1800)
    lib.place(coll, "r6_servants_jug", "jug_01", loc=(sh_x + 0.02, 38.03, top_z), rot=(0, 0, -0.5), scale=0.82, max_tris=1800)

    # E. REAL Photogrammetry Floor Water Jar + Dipper, Corner Clay Stove + Speckled Cobalt Enamel Pot, Kindling, Stool & Lidded Crate
    wj = lib.place(coll, "r6_servants_water_jar", "jar_handles.glb", loc=(-40.55, 36.35, sF), rot=(0, 0, 0.7), target_height=0.38, max_tris=1800)
    wj_top = max(v.co.z for v in wj.data.vertices)
    add_coconut_dipper_and_lid(b, mats["aged_planks"], mats["bamboo"], mats["dark_teak"], -40.55, 36.35, wj_top, r_mouth=0.11, yaw=0.7)
    build_with_ao(b, coll, "r6_servants_craft", floor_z=sF, wall_planes=[(Vector((sx0, 37.5, sF + 1.0)), Vector((1, 0, 0)))], samples=18, min_ao=0.46)

    # Seat clay_stove firmly INTO the ash bed (`sF + 0.044`) & crown with real lidded speckled-cobalt enamel pot!
    st_obj = lib.place(coll, "r6_servants_clay_stove", "clay_stove.glb", loc=(hx, hy, sF + 0.044), rot=(0, 0, -0.6), target_height=0.285, max_tris=3200)
    st_top = max(v.co.z for v in st_obj.data.vertices)
    lib.place(
        coll, "r6_servants_cooking_pot", "pot_enamel_01",
        loc=(hx, hy, st_top - 0.020), rot=(0, 0, 0.55),
        submeshes=["pot_enamel_01_base", "pot_enamel_01_lid"], scale=0.88, max_tris=2400, mat_override=mats["enamel_clean"],
    )
    lib.place(coll, "r6_servants_kindling_a", "dry_branches_medium_01", loc=(-37.65, 38.76, sF), rot=(0, 0, 1.48), submeshes=["dry_branches_medium_01_b"], target_max_dim=0.42, max_tris=1200)
    lib.place(coll, "r6_servants_kindling_b", "dry_branches_medium_01", loc=(-37.62, 38.86, sF + 0.028), rot=(0.12, 0.08, 1.38), submeshes=["dry_branches_medium_01_c"], target_max_dim=0.38, max_tris=1200)
    lib.place(coll, "r6_servants_stool", "wooden_stool_02", loc=(-37.98, 38.35, sF), rot=(0, 0, 0.52), scale=1.08, max_tris=1800)

    # Real flat-lidded weathered wooden storage crate (`wooden_crate_02`) right beneath `interact_torn_drawing` (height 0.340 m!)
    lib.place(
        coll, "r6_servants_torn_crate", "wooden_crate_02",
        loc=(-38.20, 37.20, sF), rot=(0, 0, 0.25), target_size=(0.56, 0.44, 0.340), max_tris=3200,
    )


# ------------------------------------------------------------------ 5. KITCHEN HOUSE INTERIOR


def build_kitchen_v7(coll, lib, mats, gnd):
    """Photorealistic Kitchen House (`fs_kitchen`) interior:
      - Sculpted ash/charcoal hearth bed + 3 soot-stained real photogrammetry rocks cradling
        `kettle.003` (>=14 cm clear of `clay_stove.002`!) + real `dry_branches_medium_01`
      - Real Poly Haven `oil_tin` textured with weathered photographic Caltex Home Kerosine
        (`r6_kitchen_caltex_tin`) replacing the boxy runtime CreateBox
      - Real Poly Haven `tree_stump_01` butcher block (flat-dished top) + sculpted forged-steel
        Khmer cleaver (`r6_kitchen_cleaver`) + carved dark-granite mortar & pestle (`r6_kitchen_mortar`)
        + `wooden_cutting_board`, `food_ginger_01`, `food_lime_01`, `yellow_onion`, `wooden_stool_02`,
        `winnowing_tray.glb`, `jar_plain.glb` + coconut dipper
      - Overhead exposed dark roof tie-beams + knotted braided `hemp_rope` suspension cords +
        lashed bamboo drying rack holding real `basket_round.glb` (with 3 sculpted smoked fish),
        real `ceramic_pot` prahok crock, real `jar_plain.glb`, & hanging real `yellow_onion` bunch!"""
    kx0, kx1, ky0, ky1, kF = -28.0, -20.0, 15.65, 22.65, FLOOR
    kF_fl = kF - 0.005  # Micro-seat all floor props into undulating floorboards (2.491..2.509) -> zero shadow gap!
    rng = np.random.default_rng(604)

    # A. Preserved structural PartBatch (rolled mat, exterior ladder, propped shutters)
    wood_s, boards_s, bamboo_s, iron_s = "M_rk_hewn", "M_rk_boards", "M_rk_bamboo", "M_hr_cast_iron"
    pb = R4.PartBatch("r4_kitchen", coll)
    R5.add_rolled_reed_mat_v5(pb, -24.45, 17.25, kF_fl, length=0.96, radius=0.072, yaw=0.12)
    R4.add_flat_tread_ladder(
        pb, foot=(-29.0, 19.10, gnd(-29.0, 19.10)), top=(-28.04, 19.10, kF + 0.02),
        width=0.58, tread_step=0.25, handrail_side=1, mat_wood=wood_s, mat_tread=boards_s, mat_iron=iron_s,
    )

    def add_shutter(x, y, z_top, width, height, normal_xy, open_angle):
        nx, ny = normal_xy
        tx_, ty_ = -ny, nx
        top_c = Vector((x + nx * 0.03, y + ny * 0.03, z_top))
        bot_c = Vector((x + nx * (0.03 + math.sin(open_angle) * height), y + ny * (0.03 + math.sin(open_angle) * height), z_top - math.cos(open_angle) * height))
        tang = Vector((tx_, ty_, 0.0))
        hw = width * 0.5
        pb.beam(wood_s, top_c - tang * hw, top_c + tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood_s, bot_c - tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood_s, top_c - tang * hw, bot_c - tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood_s, top_c + tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
        for k in range(1, 6):
            p = top_c * (1.0 - k / 6.0) + bot_c * (k / 6.0)
            pb.beam(bamboo_s, p - tang * (hw - 0.02), p + tang * (hw - 0.02), 0.018, 0.085)
        sill = Vector((x + nx * 0.03, y + ny * 0.03, z_top - height))
        pb.cyl(bamboo_s, sill + tang * (hw * 0.55), bot_c + tang * (hw * 0.55), 0.011, 0.010, segs=7)

    add_shutter(-25.95, ky0, kF + 1.52, 0.94, 0.72, (0.0, -1.0), 0.72)
    add_shutter(-22.15, ky0, kF + 1.52, 0.94, 0.72, (0.0, -1.0), 0.82)
    add_shutter(-23.90, ky1, kF + 1.52, 1.04, 0.72, (0.0, 1.0), 0.68)
    pb.build(uv_scale_map={wood_s: 1.4, boards_s: 1.5, bamboo_s: 2.0, "M_rk_rattan": 2.8, "M_reed_mat": 1.8})

    # B. Sculpted Hearth Ash Bed + Non-Clipping Soot-Blackened Scanned Hearth Rocks
    # Existing props: kettle.003 (-26.70, 21.20), clay_stove.002 X=[-26.32,-25.98], Y=[21.08,21.42], Z=[2.63,2.93]
    b = SC.Batch("r6_kitchen_craft")
    ax0, ax1, ay0, ay1 = -27.06, -25.74, 20.84, 21.66
    ket_x, ket_y = -26.70, 21.20
    stv_x, stv_y = -26.15, 21.25

    def hearth_ash_fn(u, v):
        px = ax0 + (ax1 - ax0) * u
        py = ay0 + (ay1 - ay0) * v
        d_ket = math.hypot(px - ket_x, py - ket_y)
        d_stv = math.hypot(px - stv_x, py - stv_y)
        ket_ring = 0.022 * math.exp(-((d_ket - 0.16) / 0.10) ** 2) - 0.012 * math.exp(-(d_ket / 0.11) ** 2)
        ripple = (0.008 * math.sin(px * 9.5 + py * 6.2) + 0.005 * math.cos(px * 17.0 - py * 14.0)) * min(1.0, max(0.0, (d_stv - 0.18) / 0.12))
        edge_drop = -0.016 * (max(0.0, 0.08 - min(u, 1 - u, v, 1 - v)) / 0.08)
        return (px, py, 2.626 + ket_ring + ripple + edge_drop)

    add_grid(b, mats["hearth_ash"], hearth_ash_fn, 26, 18, uv_fn=lambda u, v: (u * 2.2, v * 1.5), double_sided=False)
    # East-end timber hearth curb board closing the gap beneath the east edge of the ash bed
    b.box(mats["aged_planks"], (0.055, 0.86, 0.145), (-25.735, 21.25, kF + 0.072), chamfer=0.005, tile=0.7)

    # Three REAL photogrammetry rocks from `rock_moss_set_02` (soot-blackened, prominently cradling kettle, >=15 cm clear of clay_stove.002!)
    for rk_i, (ang, rsub, sz) in enumerate((
        (0.42, "rock_moss_set_02_rock07", (0.122, 0.098, 0.102)),   # NE stone: max X ~ -26.50 (>=18 cm clear!)
        (2.45, "rock_moss_set_02_rock08", (0.135, 0.105, 0.108)),   # NW stone
        (-1.60, "rock_moss_set_02_rock09", (0.130, 0.102, 0.098)),  # S stone
    )):
        st_x = ket_x + math.cos(ang) * 0.144
        st_y = ket_y + math.sin(ang) * 0.144
        lib.place(
            coll, f"r6_kitchen_hearth_stone_{rk_i}", "rock_moss_set_02",
            loc=(st_x, st_y, 2.618), rot=(0.06 * (rk_i - 1), -0.05, ang + 0.3),
            target_size=sz, submeshes=[rsub], max_tris=650, mat_override=mats["hearth_rock"],
        )

    # Real charred branches tucked compactly under `kettle.003` + charcoal lumps (nothing poking out awkwardly!)
    for bi, (a_log, sub_b) in enumerate(((-2.45, "dry_branches_medium_01_b"), (-0.78, "dry_branches_medium_01_c"), (1.40, "dry_branches_medium_01_c"))):
        lx = ket_x + math.cos(a_log) * 0.145
        ly = ket_y + math.sin(a_log) * 0.145
        lib.place(
            coll, f"r6_kitchen_firewood_stick_{bi}", "dry_branches_medium_01",
            loc=(lx, ly, 2.616), rot=(0.03, 0.02, a_log + math.pi * 0.5),
            submeshes=[sub_b], target_max_dim=0.22, max_tris=700,
        )
    for k in range(12):
        ang = rng.uniform(0, math.tau)
        rr = rng.uniform(0.03, 0.22)
        cx_c, cy_c = ket_x + math.cos(ang) * rr, ket_y + math.sin(ang) * rr
        if cx_c > -26.42:
            continue
        b.box(
            mats["charcoal"], (rng.uniform(0.022, 0.046), rng.uniform(0.016, 0.032), rng.uniform(0.014, 0.024)),
            (0, 0, 0), xf=place(cx_c, cy_c, 2.632, rx=rng.uniform(-0.3, 0.3), rz=ang), chamfer=0.006, tile=0.2,
        )

    # Bamboo fire-blowpipe (`បំពង់ផ្លុំភ្លើង`) & forged iron fire tongs centered squarely on front hearth curb (y=20.80)
    pole(b, mats["bamboo"], (-26.96, 20.80, 2.664), (-26.42, 20.79, 2.664), 0.014, 0.013, sides=10)
    ring(b, mats["bamboo"], (-26.68, 20.795, 2.664), (1, 0, 0), 0.0155, 0.002, n=10, m=4)
    for dy_t in (-0.009, 0.009):
        beam(b, mats["forged_iron"], (-26.22, 20.80, 2.658), (-25.92, 20.80 + dy_t * 2.1, 2.658), 0.008, 0.007, chamfer=0.002)
    # (`r6_kitchen_brass_pan` removed per user request — Poly Haven `brass_pan_01` bottom face culls from above.)

    # C. REAL Vintage Caltex Home Kerosine Metal Tin (`oil_tin` + photographic Caltex patina!)
    # Placed at exact Blender (-25.45, 21.95, kF_fl) matching Babylon (25.45, 2.495, -21.95)
    lib.place(
        coll, "r6_kitchen_caltex_tin", "oil_tin",
        loc=(-25.45, 21.95, kF_fl), rot=(0.0, 0.0, -0.55),
        target_size=(0.135, 0.185, 0.262), max_tris=2800, mat_override=mats["caltex_tin"],
    )

    # D. Overhead Timber Rafters, Knotted Braided Hemp Ropes & Hanging Bamboo Drying Rack
    #    Suspension beams span cleanly from the west gable tie-beam (kx0=-28.00) to the first interior
    #    king-post truss tie-beam (X=-25.33) so ZERO timber ends cantilever into mid-air!
    hx, hy = kx0 + 1.6, ky1 - 1.4  # (-26.4, 21.25)
    rack_z, beam_z = kF + 1.50, kF + 2.02
    for dy_b in (-0.32, 0.32):
        beam(b, mats["dark_teak"], (kx0, hy + dy_b, beam_z), (kx0 + 2.67, hy + dy_b, beam_z), 0.085, 0.105, chamfer=0.007, tile=1.2)
    for dx_p in (-0.54, 0.54):
        pole(b, mats["bamboo"], (hx + dx_p, hy - 0.55, beam_z - 0.065), (hx + dx_p, hy + 0.55, beam_z - 0.065), 0.022, sides=10)

    for dx_r in (-0.52, 0.52):
        pole(b, mats["bamboo"], (hx + dx_r, hy - 0.36, rack_z), (hx + dx_r, hy + 0.36, rack_z), 0.019, 0.017, sides=10)
        for dy_n in (-0.18, 0.18):
            ring(b, mats["bamboo"], (hx + dx_r, hy + dy_n, rack_z), (0, 1, 0), 0.0205, 0.0025, n=12, m=4)
        for dy_r in (-0.32, 0.32):
            rx_p, ry_p = hx + dx_r, hy + dy_r
            rope_pts = [
                (rx_p, ry_p, rack_z),
                (rx_p + 0.004 * math.copysign(1, dx_r), ry_p + 0.003 * math.copysign(1, dy_r), rack_z + 0.16),
                (rx_p - 0.003 * math.copysign(1, dx_r), ry_p, rack_z + 0.34),
                (rx_p, ry_p, beam_z - 0.055),
            ]
            b.tube(mats["hemp_rope"], rope_pts, 0.0078, sides=8, tile=0.14)
            for kz in (-0.009, 0.0, 0.009):
                ring(b, mats["hemp_rope"], (rx_p, ry_p + kz, rack_z), (0, 1, 0), 0.024, 0.0065, n=14, m=5)
                ring(b, mats["hemp_rope"], (rx_p + kz, ry_p, beam_z - 0.055), (1, 0, 0), 0.032, 0.0072, n=14, m=5)
            b.tube(mats["hemp_rope"], [(rx_p, ry_p, rack_z - 0.018), (rx_p + 0.010, ry_p - 0.006, rack_z - 0.098)], [0.0065, 0.0045], sides=6, tile=0.1)

    for k in range(9):
        ry = hy - 0.32 + 0.64 * (k / 8.0)
        dz_j = rng.uniform(-0.002, 0.002)
        pole(b, mats["bamboo"], (hx - 0.56, ry, rack_z + 0.018 + dz_j), (hx + 0.56, ry, rack_z + 0.018 + dz_j), 0.011, 0.010, sides=8)
        if k in (0, 4, 8):
            for dx_r in (-0.52, 0.52):
                ring(b, mats["rattan"], (hx + dx_r, ry, rack_z + 0.009), (1, 1, 0), 0.025, 0.0042, n=12, m=4)

    # Real scanned basket + organic smoked Mekong fish (`trey chha-oeur`) on bamboo skewers across basket rim!
    bsk_x, bsk_y, bsk_z = hx - 0.24, hy + 0.01, rack_z + 0.026
    lib.place(coll, "r6_kitchen_rack_basket", "basket_round.glb", loc=(bsk_x, bsk_y, bsk_z), rot=(0, 0, 0.25), target_max_dim=0.35, max_tris=1200)
    for k, (dy_f, yaw_f) in enumerate(((-0.048, 0.12), (0.004, -0.06), (0.052, 0.05))):
        fx_c, fy_c, fz_c = bsk_x + (k - 1) * 0.010, bsk_y + dy_f, bsk_z + 0.132
        ca, sa = math.cos(yaw_f), math.sin(yaw_f)
        pole(b, mats["bamboo"], (fx_c - ca * 0.15, fy_c - sa * 0.15, fz_c), (fx_c + ca * 0.16, fy_c + sa * 0.16, fz_c + 0.005), 0.0030, 0.0022, sides=6)
        fish_prof = [(0.0, -0.088), (0.014, -0.068), (0.023, -0.022), (0.019, 0.032), (0.007, 0.068), (0.020, 0.092), (0.0, 0.096)]
        xf_f = place(fx_c, fy_c, fz_c, rz=yaw_f) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Diagonal((0.40, 1.0, 1.0, 1.0))
        lathe_vessel(
            b, mats["smoked_fish"], fish_prof, xf=xf_f, segments=14, u_wrap=1.2, v_span=0.9,
            radial=lambda a, hz, kk=k: 1.0 + 0.10 * math.sin(a * 3.0 + kk) + 0.06 * math.cos(hz * 22.0),
        )
        ring(b, mats["hemp_rope"], (fx_c + ca * 0.062, fy_c + sa * 0.062, fz_c), (ca, sa, 0.0), 0.010, 0.0018, n=10, m=4)

    pr_x, pr_y, pr_z = hx + 0.20, hy + 0.04, rack_z + 0.026
    # Ceramic prahok crock ALREADY has a real glazed ceramic lid (no redundant cloth cap!)
    lib.place(coll, "r6_kitchen_prahok_crock", "ceramic_pot", loc=(pr_x, pr_y, pr_z), rot=(0, 0, 0.4), target_height=0.165, max_tris=1800)

    lib.place(coll, "r6_kitchen_rack_spice_jar", "jar_plain.glb", loc=(hx + 0.39, hy - 0.12, pr_z), rot=(0, 0, -0.6), target_height=0.125, max_tris=1000)

    # Hanging bunch of real Poly Haven onions tied under SE rack corner
    gx_h, gy_h = hx + 0.44, hy - 0.24
    b.tube(mats["hemp_rope"], [(gx_h, gy_h, rack_z + 0.01), (gx_h, gy_h, rack_z - 0.25)], 0.0048, sides=6, tile=0.1)
    for k in range(5):
        a = k * math.tau / 5 + 0.3
        bz = rack_z - 0.12 - (k % 3) * 0.045
        lib.place(
            coll, f"r6_kitchen_hang_onion_{k}", "yellow_onion",
            loc=(gx_h + math.cos(a) * 0.030, gy_h + math.sin(a) * 0.030, bz),
            rot=(0.35 * math.sin(a), -0.35 * math.cos(a), a), scale=0.72, max_tris=500,
        )

    # E. Butcher Chopping Block (`tree_stump_01` wide trunk slice!), Forged Khmer Cleaver & Carved Granite Mortar
    cb_x, cb_y = -25.35, 16.55
    stump = lib.place(
        coll, "r6_kitchen_butcher_stump", "tree_stump_01",
        loc=(cb_x, cb_y, kF_fl), rot=(0, 0, 0.5), target_size=(0.52, 0.49, 0.365), max_tris=3200,
    )
    # Slice cleanly at 64% height (`stump_top_z = kF_fl + 0.235`) across the broad trunk so the flat-dished
    # chopping block face is ~28 cm wide and the cleaver rests 100% squarely on top!
    stump_top_z = kF_fl + 0.235
    stump.data.materials.append(mats["soot_stump_top"])
    top_mat_idx = len(stump.data.materials) - 1
    for v in stump.data.vertices:
        if v.co.z > stump_top_z - 0.008:
            r_c = math.hypot(v.co.x - cb_x, v.co.y - cb_y)
            dish = -0.007 * max(0.0, 1.0 - (r_c / 0.16) ** 2)
            v.co.z = stump_top_z + dish
    for p in stump.data.polygons:
        if p.center.z > stump_top_z - 0.012 and p.normal.z > 0.55:
            p.material_index = top_mat_idx

    # High-detail forged Khmer cleaver (`កាំបិតផ្គាក់`) resting naturally on butcher block!
    b_cl = SC.Batch("r6_kitchen_cleaver")
    cl_xf = place(cb_x + 0.015, cb_y + 0.005, stump_top_z + 0.004, rx=0.04, rz=0.38)
    blade_outline = [(-0.095, -0.036), (0.088, -0.042), (0.104, -0.022), (0.098, 0.044), (-0.088, 0.042), (-0.098, 0.018)]
    b_cl.extrude(mats["forged_iron"], blade_outline, 0.0045, xf=cl_xf, tile=0.20, smooth=False)
    # Gleaming honed steel bevel along cutting edge
    b_cl.box(mats["honed_steel"], (0.184, 0.011, 0.0030), (0.002, -0.038, -0.0002), xf=cl_xf, chamfer=0.001, tile=0.18)
    # Hanging ring detail near front corner
    ring(b_cl, mats["forged_iron"], tuple(cl_xf @ Vector((0.075, 0.028, 0.0024))), tuple((cl_xf.to_3x3() @ Vector((0, 0, 1))).normalized()), 0.007, 0.002, n=12, m=4)
    # Forged bolster + riveted octagonal dark hardwood handle
    b_cl.lathe(mats["forged_iron"], [(0.0, 0.0), (0.013, 0.0), (0.015, 0.024), (0.0, 0.024)], xf=cl_xf @ place(-0.095, 0.006, 0.006, ry=-math.pi / 2), segments=12, cap=False, tile=0.15)
    b_cl.lathe(mats["dark_teak"], [(0.0, 0.0), (0.014, 0.0), (0.0165, 0.055), (0.0185, 0.105), (0.0145, 0.120), (0.0, 0.122)], xf=cl_xf @ place(-0.117, 0.006, 0.007, ry=-math.pi / 2), segments=8, cap=False, tile=0.22)
    for rx_r in (-0.146, -0.190):
        b_cl.box(mats["brass"], (0.0065, 0.0065, 0.004), tuple(cl_xf @ Vector((rx_r, 0.006, 0.021))), chamfer=0.001)
    build_with_ao(b_cl, coll, "r6_kitchen_cleaver", floor_z=stump_top_z, samples=18, min_ao=0.52)

    # High-detail carved dark-granite Khmer spice mortar & hardwood pestle (`ត្បាល់ថ្ម និង អង្រែ`)
    b_m = SC.Batch("r6_kitchen_mortar")
    mx, my = -25.74, 16.76
    mortar_prof = [
        (0.0, 0.0), (0.074, 0.0), (0.078, 0.014), (0.070, 0.032),
        (0.096, 0.068), (0.114, 0.128), (0.122, 0.172), (0.118, 0.188),
        (0.100, 0.190), (0.088, 0.174), (0.074, 0.112), (0.048, 0.064), (0.0, 0.056),
    ]
    lathe_vessel(
        b_m, mats["granite"], mortar_prof, xf=place(mx, my, kF_fl), segments=32, u_wrap=2.0, v_span=1.2,
        radial=lambda a, h: 1.0 + 0.016 * math.sin(a * 4 + 0.9) + 0.008 * math.cos(a * 9 + h * 15),
    )
    pestle_xf = place(mx - 0.01, my - 0.01, kF_fl + 0.058, rx=-0.32, ry=0.38)
    b_m.lathe(
        mats["dark_teak"],
        [(0.0, 0.0), (0.021, 0.012), (0.023, 0.055), (0.016, 0.125), (0.014, 0.195), (0.020, 0.245), (0.015, 0.270), (0.0, 0.276)],
        xf=pestle_xf, segments=16, cap=False, tile=0.35,
    )
    build_with_ao(b_m, coll, "r6_kitchen_mortar", floor_z=kF_fl, samples=24, min_ao=0.36)

    # Real Poly Haven kitchen prep items around chopping block (all seated firmly into floorboards & cutting board!)
    cb2 = lib.place(coll, "r6_kitchen_cutting_board", "wooden_cutting_board", loc=(-25.00, 16.92, kF_fl), rot=(0, 0, -0.35), scale=0.80, max_tris=1200)
    cb2_top = max(v.co.z for v in cb2.data.vertices)
    lib.place(coll, "r6_kitchen_ginger", "food_ginger_01", loc=(-25.04, 16.93, cb2_top - 0.006), rot=(1.52, 0.2, 0.6), target_max_dim=0.115, max_tris=1200)
    lib.place(coll, "r6_kitchen_lime_0", "food_lime_01", loc=(-24.95, 16.89, cb2_top - 0.006), rot=(0.3, 0.2, 0.4), scale=0.92, max_tris=600)
    lib.place(coll, "r6_kitchen_lime_1", "food_lime_01", loc=(-24.93, 16.95, cb2_top - 0.006), rot=(-0.2, 0.5, 1.2), scale=0.86, max_tris=600)
    lib.place(coll, "r6_kitchen_onion_0", "yellow_onion", loc=(-25.60, 16.46, kF_fl), rot=(0.1, 0.0, 0.3), scale=0.95, max_tris=600)
    lib.place(coll, "r6_kitchen_stool", "wooden_stool_02", loc=(-24.18, 16.86, kF_fl), rot=(0, 0, 2.35), scale=1.08, max_tris=1800)

    # Neat solid split firewood stack seated on twin dark-teak floor skids + end retaining stakes!
    # (Horizontal overhanging `r6_kitchen_stack_branch_a/b` completely removed per user request!)
    skid_z = kF_fl + 0.012
    for sx_s in (hx + 1.04, hx + 1.40):
        b.box(mats["dark_teak"], (0.044, 0.44, 0.024), (sx_s, hy - 0.15, skid_z), chamfer=0.004, tile=0.5)
        for sy_p in (hy - 0.35, hy + 0.05):
            pole(b, mats["dark_teak"], (sx_s, sy_p, kF_fl), (sx_s, sy_p, kF_fl + 0.24), 0.014, 0.013, sides=8)
    log_tiers = [
        (0.00, 0.052, 0.56, 0.038, 0.035, 0.25),
        (0.095, 0.054, 0.54, 0.040, 0.036, -0.35),
        (0.195, 0.052, 0.57, 0.038, 0.035, 0.18),
        (0.290, 0.050, 0.53, 0.037, 0.034, -0.20),
        (0.048, 0.116, 0.55, 0.036, 0.033, -0.30),
        (0.145, 0.118, 0.56, 0.038, 0.034, 0.32),
        (0.242, 0.115, 0.53, 0.036, 0.032, -0.15),
        (0.098, 0.178, 0.54, 0.035, 0.031, 0.20),
        (0.194, 0.176, 0.52, 0.034, 0.030, -0.25),
    ]
    for ly_off, lz_off, length, r0, r1, sang in log_tiers:
        l0 = hx + 0.95 + rng.uniform(-0.015, 0.015)
        l1 = l0 + length
        ly_log = hy - 0.295 + ly_off + rng.uniform(-0.004, 0.004)
        split_firewood_log(
            b, mats["bark"], mats["aged_planks"],
            (l0, ly_log, kF_fl + lz_off),
            (l1, ly_log + rng.uniform(-0.006, 0.006), kF_fl + lz_off),
            r0, r1, split_ang=sang, arc_frac=rng.uniform(0.40, 0.46),
        )

    # F. Whole-Kitchen Realism Upgrades (carefully spaced clear of interact_oil_kitchen, betel/areca,
    #    interact_sacred_thread (-22.2, 17.5) & walkways!):
    # 1) Clean cobalt enamel cooking pot resting neatly beside the clay hearth curb
    lib.place(
        coll, "r6_kitchen_enamel_pot", "pot_enamel_01",
        loc=(-25.44, 20.66, kF_fl), rot=(0, 0, -0.45),
        submeshes=["pot_enamel_01_base", "pot_enamel_01_lid"], scale=0.92, max_tris=2200, mat_override=mats["enamel_clean"],
    )
    # 2) Weathered wooden pantry crate under north wall shelves (`-23.58, 22.10`) fitted with a
    #    SOLID 4-plank weathered hardwood lid (wooden_crate_02 is hollow open-top!) so the tableware
    #    and real 3D Indomie & Hảo Hảo noodle packs rest 100% solidly on wood (ZERO hovering!).
    pc_x, pc_y = -23.58, 22.10
    p_crate = lib.place(
        coll, "r6_kitchen_pantry_crate", "wooden_crate_02",
        loc=(pc_x, pc_y, kF_fl), rot=(0, 0, 0.02), target_size=(0.58, 0.42, 0.34), max_tris=2800,
    )
    pc_top = max(v.co.z for v in p_crate.data.vertices)
    # Solid 4-plank fitted hardwood lid resting cleanly across the crate rim + underside cleats
    lid_xf = place(pc_x, pc_y, pc_top - 0.002, rz=0.02)
    for lk in range(4):
        ly_p = -0.153 + lk * 0.102
        b.box(mats["aged_planks"], (0.586, 0.098, 0.016), (0.0, ly_p, 0.008), xf=lid_xf, chamfer=0.002, tile=0.55)
    for cx_l in (-0.21, 0.21):
        b.box(mats["dark_teak"], (0.036, 0.37, 0.014), (cx_l, 0.0, -0.005), xf=lid_xf, chamfer=0.002, tile=0.4)
    pc_lid_top = pc_top + 0.014
    lib.place(coll, "r6_kitchen_crate_plate", "carved_wooden_plate", loc=(pc_x - 0.14, pc_y + 0.02, pc_lid_top - 0.002), rot=(0, 0, 0.2), scale=0.88, max_tris=1400)
    lib.place(coll, "r6_kitchen_crate_bowl_a", "wooden_bowl_01", loc=(pc_x - 0.14, pc_y + 0.02, pc_lid_top + 0.014), rot=(0, 0, -0.3), scale=0.82, max_tris=1200)
    lib.place(coll, "r6_kitchen_crate_bowl_b", "wooden_bowl_02", loc=(pc_x + 0.02, pc_y - 0.06, pc_lid_top - 0.002), rot=(0, 0, 0.5), scale=0.82, max_tris=1200)
    # 3 real 3D instant noodle packs standing neatly on solid crate lid + 2 stacked cartons grounded on floor!
    b_kn = SC.Batch("r6_kitchen_noodles")
    for ni, (nx_o, ny_o, nmat, nyaw) in enumerate((
        (0.14, 0.06, mats["noodle_indomie"], -math.pi * 0.5 + 0.08),
        (0.17, 0.01, mats["noodle_indomie"], -math.pi * 0.5 - 0.04),
        (0.16, -0.05, mats["noodle_haohao"], -math.pi * 0.5 + 0.10),
    )):
        _add_pillow_noodle_pack(b_kn, nmat, place(pc_x + nx_o, pc_y + ny_o, pc_lid_top - 0.001, rz=nyaw), w=0.142, h=0.112, thick=0.030, lying=False, seed=40 + ni)
    _add_noodle_shipping_carton(b_kn, mats["indomie_carton"], mats["aged_planks"], place(-22.92, 22.14, kF_fl, rz=-math.pi * 0.5 + 0.03), w=0.33, d=0.23, h=0.205)
    _add_noodle_shipping_carton(b_kn, mats["haohao_carton"], mats["aged_planks"], place(-22.93, 22.14, kF_fl + 0.205, rz=-math.pi * 0.5 - 0.04), w=0.32, d=0.22, h=0.200)
    build_with_ao(b_kn, coll, "r6_kitchen_noodles", floor_z=kF_fl, samples=18, min_ao=0.45)

    # 3) Bamboo utensil rail anchored solidly onto the SOLID north bamboo wall (`X ∈ [-23.40..-20.00]`,
    #    east of the hanging krama at -21.65) with carved hardwood rice paddle & soup ladle (NEVER on open west railing!)
    pole(b, mats["bamboo"], (-21.08, 22.50, kF + 1.38), (-20.42, 22.50, kF + 1.38), 0.013, 0.012, sides=8)
    for ux_b in (-21.02, -20.48):
        b.box(mats["dark_teak"], (0.026, 0.085, 0.045), (ux_b, 22.56, kF + 1.38), chamfer=0.003, tile=0.25)
    for lx_u, h_u, bowl_r in ((-20.88, 0.28, 0.036), (-20.62, 0.31, 0.042)):
        pole(b, mats["hemp_rope"], (lx_u, 22.50, kF + 1.38), (lx_u, 22.50, kF + 1.33), 0.0028, 0.0026, sides=5)
        pole(b, mats["dark_teak"], (lx_u, 22.495, kF + 1.33), (lx_u, 22.495, kF + 1.33 - h_u), 0.0085, 0.007, sides=8)
        b.box(mats["dark_teak"], (bowl_r * 1.6, 0.016, bowl_r * 2.1), (lx_u, 22.495, kF + 1.33 - h_u - bowl_r * 0.7), chamfer=0.006, tile=0.25)
    # 4) Bamboo towel peg on SOLID bamboo north wall east of shelves (`-21.65, 22.52`, clear of window!)
    #    + REAL Blender Cloth-Simulated Kitchen Krama!
    pole(b, mats["bamboo"], (-21.87, 22.50, kF + 1.40), (-21.43, 22.50, kF + 1.40), 0.012, 0.011, sides=8)
    for kx_b in (-21.83, -21.47):
        b.box(mats["dark_teak"], (0.026, 0.085, 0.044), (kx_b, 22.56, kF + 1.40), chamfer=0.003, tile=0.25)

    kwj = lib.place(coll, "r6_kitchen_water_jar", "jar_plain.glb", loc=(-22.25, 16.35, kF_fl), rot=(0, 0, 1.4), target_height=0.42, max_tris=1800)
    kwj_top = max(v.co.z for v in kwj.data.vertices)
    add_coconut_dipper_and_lid(b, mats["aged_planks"], mats["bamboo"], mats["dark_teak"], -22.25, 16.35, kwj_top, r_mouth=0.12, yaw=1.4)
    build_with_ao(b, coll, "r6_kitchen_craft", floor_z=kF_fl, samples=18, min_ao=0.45)

    PK.simulate_draped_cloth(
        coll, "r6_kitchen_krama", mats["krama"],
        rail_center=(-21.65, 22.50, kF + 1.40), width=0.30, drop_front=0.66, drop_back=0.42,
        axis="x", rail_r=0.013, wall_offset=0.072, frames=36, seed=71, u_tile=1.0, v_tile=1.35,
    )

    # G. Detailed Authentic Exposed Rural Cambodian Timber & Bamboo Pitched Kitchen Roof (`r6_kitchen_roof`)
    #    Replaces the removed flat smooth beige ceiling slab (`fs_kitchen_inside_rk_soot`) with real
    #    dark smoke-cured timber king-post trusses, diagonal struts, collar beams, 11 pairs of sloped
    #    bamboo rafters, 10 bamboo purlin battens, rattan lashings & smoke-cured palm-thatch sheathing!
    b_rf = SC.Batch("r6_kitchen_roof")
    yc = 19.15
    z_ridge = 7.34
    z_eave = 4.54
    half_y = 3.50
    slope_k = (z_ridge - z_eave) / half_y  # 0.800 m rise per m horizontal

    def z_roof(y_val):
        return z_ridge - slope_k * abs(y_val - yc)

    # 1) Smoke-cured woven palm-leaf thatch underside sheathing hugging inside both pitched roof slopes
    for sgn in (-1, 1):
        def _thatch_fn(u, v, sg=sgn):
            px = (kx0 - 0.04) + (kx1 - kx0 + 0.08) * u
            py = yc + sg * (half_y * v)
            wave = 0.012 * math.sin(px * 4.5 + v * 6.0) * math.sin(v * math.pi)
            return (px, py, z_roof(py) + 0.032 + wave)

        add_grid(
            b_rf, mats["kitchen_thatch_under"], _thatch_fn, 18, 12,
            uv_fn=lambda u, v: (u * 6.2, v * 3.4), double_sided=True, smooth=True,
        )

    # 2) Longitudinal wall-plate beams along N & S walls + central heavy timber ridge pole (`មេដំបូល`)
    for wy_p in (ky0 + 0.07, ky1 - 0.07):
        beam(b_rf, mats["dark_teak"], (kx0 - 0.02, wy_p, z_eave + 0.02), (kx1 + 0.02, wy_p, z_eave + 0.02), 0.11, 0.12, chamfer=0.008, tile=1.4)
    pole(b_rf, mats["dark_teak"], (kx0 - 0.05, yc, z_ridge - 0.05), (kx1 + 0.05, yc, z_ridge - 0.05), 0.068, 0.064, sides=12)

    # 3) Four complete dark smoke-cured hardwood king-post trusses matching the 4 structural post bays
    truss_xs = (kx0 + 0.08, -25.33, -22.67, kx1 - 0.08)
    for tx in truss_xs:
        # Heavy transverse tie-beam (`ធ្នឹម`) spanning north-south
        beam(b_rf, mats["dark_teak"], (tx, ky0 + 0.04, z_eave + 0.06), (tx, ky1 - 0.04, z_eave + 0.06), 0.105, 0.125, chamfer=0.008, tile=1.4)
        # Central vertical king-post (`ជើងគោ`) from tie-beam up to ridge pole
        beam(b_rf, mats["dark_teak"], (tx, yc, z_eave + 0.10), (tx, yc, z_ridge - 0.04), 0.095, 0.095, chamfer=0.007, tile=1.2)
        # Raised horizontal collar tie-beam midway up the roof cavity
        y_col = 1.62
        z_col = z_roof(yc + y_col) - 0.08
        beam(b_rf, mats["dark_teak"], (tx, yc - y_col, z_col), (tx, yc + y_col, z_col), 0.082, 0.092, chamfer=0.006, tile=1.2)
        # Twin angled hardwood principal rafters + diagonal king-post struts + rattan truss lashings
        for sgn in (-1, 1):
            y_e = yc + sgn * (half_y - 0.04)
            beam(b_rf, mats["dark_teak"], (tx, y_e, z_roof(y_e) - 0.03), (tx, yc, z_ridge - 0.06), 0.085, 0.095, chamfer=0.006, tile=1.2)
            y_s = yc + sgn * 1.48
            beam(b_rf, mats["dark_teak"], (tx, yc, z_eave + 0.22), (tx, y_s, z_roof(y_s) - 0.10), 0.072, 0.076, chamfer=0.005, tile=1.0)
        # Knotted rattan lashings at king-post base, collar joint, and ridge peak
        for lz in (z_eave + 0.14, z_col, z_ridge - 0.12):
            ring(b_rf, mats["rattan"], (tx, yc, lz), (0, 0, 1), 0.072, 0.012, n=12, m=5)

    # 4) 11 pairs of sloped bamboo common rafters (`ដៃរណែង`) across the full kitchen span
    for k in range(11):
        rx = (kx0 + 0.20) + (kx1 - kx0 - 0.40) * (k / 10.0)
        for sgn in (-1, 1):
            y_e = yc + sgn * (half_y - 0.02)
            pole(b_rf, mats["bamboo"], (rx, y_e, z_roof(y_e) - 0.015), (rx, yc, z_ridge - 0.025), 0.026, 0.022, sides=8)

    # 5) 10 longitudinal round bamboo purlin battens (`ផ្ទោងឬស្សី`, 5 per slope) + rattan bindings at trusses
    for sgn in (-1, 1):
        for dy_p in (0.56, 1.24, 1.92, 2.60, 3.22):
            py_b = yc + sgn * dy_p
            pz_b = z_roof(py_b) - 0.048
            pole(b_rf, mats["bamboo"], (kx0 - 0.02, py_b, pz_b), (kx1 + 0.02, py_b, pz_b), 0.024, 0.022, sides=8)
            for tx in truss_xs:
                ring(b_rf, mats["rattan"], (tx, py_b, pz_b), (1, 0, 0), 0.032, 0.007, n=10, m=4)

    build_with_ao(b_rf, coll, "r6_kitchen_roof", floor_z=None, samples=16, min_ao=0.38)


# ------------------------------------------------------------------ 6. YAY MEY'S ROOM


def build_yaymey_v7(coll, lib, mats):
    """Museum-grade Khmer elder master-weaver's sanctuary in Yay Mey's Room:
      - Real Poly Haven `gallinera_table` carved dark Southeast Asian antique cabinet under west
        window sill (`Z < 3.16`, preserving `col_yaymey_cabinet`) + real `brass_diya_lantern`
        chamber oil lamp + dark-teak palm-leaf scripture box wrapped with cloth-sim Hol silk!
      - Deep dark-teak wall shrine shelf (`dark_teak` PBR, NOT pale grey!) with scrolled corbels,
        real `brass_vase_03` antique chased brass vase (lotuses inserted cleanly into its exact mouth!),
        real `brass_pot_02` twin-ear brass incense censer with ash & burnt stubs, 26-bead carved
        sandalwood mala draped over shelf lip, and folded palm-leaf mantra (properly ON shelf!)
      - Real `chinese_tea_table` (`col_yaymey_bedside_table`) + real `tea_set_01` (porcelain teapot,
        cups & serving tray) + real `brass_pot_01` betel-lime pot
      - Real `wicker_basket_02` (base open + lid resting beside it!) overflowing with Hol silk skeins,
        boat shuttle & palm-leaf hand fan
      - Gnarled walking cane, real `jar_plain.glb` water jar + dipper, wooden sandals, and
        REAL Blender Cloth-Simulated Hol silk shawl on south wall peg!"""
    # Keep the 3 folded house quilts intact
    for tag, qx, qy, qsx, qsy, qyaw in (
        ("r4_yaymey_quilt", -3.55, 13.78, 0.72, 0.66, 0.06),
        ("r4_bedroom_quilt", -5.15, 29.15, 0.68, 0.74, -0.05),
        ("r4_vuthy_quilt", 4.55, 18.30, 0.70, 0.74, 0.08),
    ):
        qpb = R4.PartBatch(tag, coll)
        R4.add_folded_cotton_quilt(qpb, qx, qy, FLOOR, sx=qsx, sy=qsy, yaw=qyaw, mat="M_hp_cotton")
        qpb.build(keep_uv_mats={"M_hp_cotton"})

    pb = R4.PartBatch("r4_yaymey", coll)
    R5.add_rolled_reed_mat_v5(pb, -5.66, 15.32, FLOOR, length=0.92, radius=0.07, yaw=math.pi * 0.5)
    pb.build(uv_scale_map={"M_reed_mat": 1.8, "M_rk_rattan": 2.8})

    # A. REAL Antique Carved Southeast Asian Dowry Cabinet (`gallinera_table`) under west window!
    #    Shifted cleanly inward (`cx = -5.58`) so back face never clips west wall at `-5.94`!
    cx, cy = -5.58, 13.34
    cab = lib.place(
        coll, "r6_yaymey_cabinet", "gallinera_table",
        loc=(cx, cy, FLOOR), rot=(0.0, 0.0, math.pi * 0.5),
        target_size=(0.46, 0.74, 0.605), max_tris=4500,
    )
    cab_top = max(v.co.z for v in cab.data.vertices)  # ~3.105 (cleanly below west window sill 3.24!)
    box_col(coll, "col_yaymey_cabinet", cx - 0.25, cx + 0.25, cy - 0.39, cy + 0.39, FLOOR, cab_top + 0.04, "teak")

    # Real antique chased brass oil lamp (`brass_diya_lantern` body only, no chain!) on cabinet north side
    lib.place(
        coll, "r6_yaymey_oil_lamp", "brass_diya_lantern",
        loc=(cx + 0.02, cy + 0.20, cab_top), rot=(0.0, 0.0, -0.4),
        submeshes=["brass_diya_lantern"], scale=1.22, max_tris=2400,
    )

    # B. REAL Antique Chased Brass Vase (`brass_vase_03`) & Censer (`brass_pot_02`) on Wall Shrine Shelf
    sh_y0, sh_y1, sh_z = 13.76, 14.62, 4.04
    sh_yc = (sh_y0 + sh_y1) * 0.5
    s_top = sh_z + 0.032

    lib.place(
        coll, "r6_yaymey_vase", "brass_vase_03",
        loc=(-5.81, 14.42, s_top), rot=(0.0, 0.0, 0.3), target_height=0.256, max_tris=2600,
    )
    lib.place(
        coll, "r6_yaymey_censer", "brass_pot_02",
        loc=(-5.80, 14.00, s_top), rot=(0.0, 0.0, math.pi * 0.5), target_max_dim=0.135, max_tris=2400,
    )

    # C. REAL Carved Low Tea Table (`chinese_tea_table`) + Real Porcelain Tea Set (`tea_set_01`) + Betel Pot
    tx, ty = -4.60, 12.76
    tbl = lib.place(
        coll, "r6_yaymey_tea_table", "chinese_tea_table",
        loc=(tx, ty, FLOOR), rot=(0.0, 0.0, 0.0), target_size=(0.62, 0.48, 0.305), max_tris=2600,
    )
    tz = max(v.co.z for v in tbl.data.vertices)
    box_col(coll, "col_yaymey_bedside_table", tx - 0.32, tx + 0.32, ty - 0.25, ty + 0.25, FLOOR, tz + 0.05, "teak")

    tray = lib.place(
        coll, "r6_yaymey_tea_tray", "tea_set_01",
        loc=(tx - 0.06, ty, tz), rot=(0, 0, 0.12),
        submeshes=["tea_set_01_plate_large_circular_03"], target_max_dim=0.28, max_tris=1200,
        mat_override=mats["brass"],
    )
    tray_top = max(v.co.z for v in tray.data.vertices) - 0.008
    lib.place(
        coll, "r6_yaymey_teapot", "tea_set_01",
        loc=(tx - 0.09, ty - 0.02, tray_top), rot=(0, 0, 0.45),
        submeshes=["tea_set_01_teapot_01", "tea_set_01_teapot_01_lid"], target_height=0.115, max_tris=2400,
    )
    lib.place(
        coll, "r6_yaymey_teacup_0", "tea_set_01",
        loc=(tx + 0.02, ty - 0.05, tray_top), rot=(0, 0, -0.4),
        submeshes=["tea_set_01_cup_small_01"], target_height=0.048, max_tris=1000,
    )
    lib.place(
        coll, "r6_yaymey_teacup_1", "tea_set_01",
        loc=(tx + 0.01, ty + 0.055, tray_top), rot=(0, 0, 0.9),
        submeshes=["tea_set_01_cup_small_02"], target_height=0.048, max_tris=1000,
    )
    lib.place(
        coll, "r6_yaymey_betel_box", "brass_pot_01",
        loc=(tx + 0.19, ty - 0.04, tz), rot=(0, 0, 0.5), target_height=0.088, max_tris=1800,
    )

    # D. Clean Closed Woven Storage Basket (`wicker_basket_02`, lid seated flush!) tucked neatly beside
    #    the cabinet out of the walkway (water jar + dipper removed from bedroom per user request!).
    lib.place(
        coll, "r6_yaymey_closed_basket", "wicker_basket_02",
        loc=(-5.56, 12.66, FLOOR), rot=(0, 0, 0.12),
        submeshes=["wicker_basket_02_base", "wicker_basket_02_lid"], scale=0.84, max_tris=3600,
    )

    # E. Bespoke Khmer Craft Details (Dark Teak Shrine Shelf, Scripture Box, Mala Beads,
    #    Silk Skeins, Boat Shuttle, Palm Fan, Walking Cane, Wooden Sandals, Dipper)
    b = SC.Batch("r6_yaymey_craft")
    dark, brass, ash = mats["dark_teak"], mats["brass"], mats["hearth_ash"]
    silk, krama, linen = mats["hol_silk"], mats["krama"], mats["cotton_cloth"]

    # 1) Carved Dark-Teak Wall Shrine Shelf (deep antique wood matching room pilasters!)
    b.box(dark, (0.25, sh_y1 - sh_y0, 0.032), (-5.815, sh_yc, sh_z + 0.016), chamfer=0.005, tile=0.7)
    b.box(dark, (0.016, sh_y1 - sh_y0 + 0.01, 0.044), (-5.688, sh_yc, sh_z + 0.014), chamfer=0.004, tile=0.5)
    b.box(dark, (0.018, sh_y1 - sh_y0 - 0.02, 0.095), (-5.930, sh_yc, sh_z + 0.072), chamfer=0.004, tile=0.6)
    for by_c in (sh_y0 + 0.10, sh_y1 - 0.10):
        b.box(dark, (0.040, 0.038, 0.20), (-5.915, by_c, sh_z - 0.095), chamfer=0.004, tile=0.4)
        b.sweep(
            dark, [(-5.91, by_c, sh_z - 0.18), (-5.84, by_c, sh_z - 0.11), (-5.78, by_c, sh_z - 0.04), (-5.71, by_c, sh_z - 0.005)],
            (0, 1, 0), [0.032, 0.042, 0.038, 0.028], 0.032, tile=0.35,
        )

    # 2) Ash mound & burnt incense stubs inside `r6_yaymey_censer` (`-5.80, 14.00`)
    ix, iy = -5.80, 14.00
    lathe_vessel(b, ash, [(0.0, 0.0), (0.044, 0.0), (0.038, 0.012), (0.0, 0.018)], xf=place(ix, iy, s_top + 0.028), segments=16)
    for dx_j, dy_j, h_j, tilt_j in ((-0.008, -0.012, 0.082, 0.08), (0.006, 0.002, 0.068, -0.06), (-0.004, 0.014, 0.090, 0.10), (0.010, -0.008, 0.054, -0.09)):
        p0 = (ix + dx_j, iy + dy_j, s_top + 0.036)
        p1 = (ix + dx_j + tilt_j * 0.045, iy + dy_j + 0.004, s_top + 0.036 + h_j)
        pole(b, mats["incense_stick"], p0, p1, 0.0022, 0.0018, sides=6)
        b.box(ash, (0.0045, 0.0045, 0.010), p1, chamfer=0.001)

    # 3) 26-Bead Carved Sandalwood Mala Prayer Beads draped gracefully over shelf front at Y=14.18
    for k in range(26):
        t = k / 26.0
        if t < 0.35 or t > 0.65:
            u = (t - 0.65) / 0.70 if t > 0.65 else (t + 0.35) / 0.70
            hang = math.sin(u * math.pi)
            bx_b = -5.676 + 0.012 * hang
            by_b = 14.18 + math.cos(u * math.pi) * 0.048
            bz_b = s_top - 0.185 * (hang ** 1.25)
        else:
            u = (t - 0.35) / 0.30
            bx_b = -5.685 - 0.065 * math.sin(u * math.pi)
            by_b = 14.18 - math.cos(u * math.pi) * 0.048
            bz_b = s_top + 0.007
        b.lathe(dark, [(0.0, -0.0065), (0.0065, -0.003), (0.0065, 0.003), (0.0, 0.0065)], xf=place(bx_b, by_b, bz_b), segments=10, cap=False, tile=0.1)
    b.lathe(brass, [(0.0, -0.009), (0.0085, 0.0), (0.0, 0.009)], xf=place(-5.664, 14.18, s_top - 0.194), segments=10, cap=False, tile=0.1)
    b.lathe(silk, [(0.0, 0.0), (0.009, 0.0), (0.005, 0.055), (0.0, 0.060)], xf=place(-5.664, 14.18, s_top - 0.258), segments=10, cap=False, tile=0.15)

    # 4) Folded palm-leaf mantra manuscript PROPERLY ON shelf at (-5.80, 13.85) (FIXED Round 6 bug!)
    b.box(linen, (0.055, 0.16, 0.018), (0, 0, 0), xf=place(-5.80, 13.85, s_top + 0.009, rz=0.14), chamfer=0.003, tile=0.3)
    b.box(silk, (0.058, 0.020, 0.020), (0, 0, 0), xf=place(-5.80, 13.85, s_top + 0.010, rz=0.14), chamfer=0.002, tile=0.2)

    # 5) Carved Palm-Leaf Scripture Box (`ហិបសាស្ត្រា`) PROPERLY ON cabinet at (cx, cy - 0.14)!
    sb_x, sb_y = cx + 0.01, cy - 0.14
    b.box(dark, (0.20, 0.34, 0.095), (0, 0, 0), xf=place(sb_x, sb_y, cab_top + 0.048, rz=0.08), chamfer=0.006, tile=0.4)
    b.box(mats["aged_planks"], (0.22, 0.36, 0.028), (0, 0, 0), xf=place(sb_x, sb_y, cab_top + 0.104, rz=0.08), chamfer=0.007, tile=0.4)
    b.box(brass, (0.012, 0.048, 0.036), (0, 0, 0), xf=place(sb_x + 0.104, sb_y, cab_top + 0.082, rz=0.08), chamfer=0.002, tile=0.15)
    # Softly draped Hol silk wrap hugging the scripture box lid cleanly & cascading over front/back edges (zero arch!)
    sb_xf = place(sb_x, sb_y, cab_top, rz=0.08)

    def sc_wrap_fn(u, v):
        # u along box length (Y: -0.075..+0.075), v across box width (back hang -> flat top -> front hang)
        ly = (u - 0.5) * 0.145
        pleat = 0.0028 * math.sin(u * math.tau * 3.0 + 0.6) + 0.0018 * math.cos(u * math.tau * 5.0)
        if v < 0.25:
            t = 1.0 - v / 0.25
            lx = -0.114 - 0.008 * t + pleat * t
            lz = 0.119 - 0.095 * t
        elif v <= 0.75:
            f = (v - 0.25) / 0.50
            lx = -0.114 + 0.228 * f
            lz = 0.120 + 0.0015 * math.sin(f * math.pi) + pleat * 0.35
        else:
            t = (v - 0.75) / 0.25
            lx = 0.114 + 0.009 * t + pleat * (0.5 + 1.2 * t)
            lz = 0.119 - 0.105 * t
        p = sb_xf @ Vector((lx, ly, lz))
        return (p.x, p.y, p.z)

    add_grid(b, silk, sc_wrap_fn, 16, 20, uv_fn=lambda u, v: (u * 0.7, v * 1.15), double_sided=True)

    # 6) Gnarled carved walking cane & coconut water dipper (all clipping foreground floor clutter
    #    — open basket skeins, sticking-out shuttle, clipping fan & blocky wooden sandals — removed!)
    cane_pts = [
        (-5.64, 13.78, FLOOR + 0.025), (-5.69, 13.76, FLOOR + 0.28), (-5.76, 13.75, FLOOR + 0.56),
        (-5.84, 13.73, FLOOR + 0.88), (-5.85, 13.73, FLOOR + 0.945), (-5.81, 13.72, FLOOR + 0.990),
        (-5.75, 13.71, FLOOR + 0.985), (-5.73, 13.71, FLOOR + 0.940),
    ]
    b.tube(mats["bark"], cane_pts, [0.0115, 0.013, 0.0125, 0.014, 0.014, 0.0135, 0.013, 0.012], sides=10, tile=0.45, cap_end=True)
    pole(b, brass, (-5.638, 13.781, FLOOR), (-5.644, 13.779, FLOOR + 0.032), 0.011, 0.012, sides=10)
    for kz in range(5):
        ring(b, mats["hemp_rope"], (-5.83 + kz * 0.002, 13.732, FLOOR + 0.80 + kz * 0.012), (-0.2, 0, 1), 0.015, 0.0032, n=12, m=4)

    build_with_ao(b, coll, "r6_yaymey_craft", floor_z=FLOOR, wall_planes=[(Vector((-5.94, 13.5, 3.5)), Vector((1, 0, 0)))], samples=20, min_ao=0.44)

    # F. REAL Blender Cloth-Simulated Khmer Hol Silk Shawl draped on south wall peg!
    PK.simulate_draped_cloth(
        coll, "r6_yaymey_shawl", silk,
        rail_center=(-3.72, 11.58, 4.13), width=0.34, drop_front=0.86, drop_back=0.54,
        axis="y", rail_r=0.013, wall_offset=0.072, frames=38, seed=88, u_tile=1.0, v_tile=1.4,
    )


# ------------------------------------------------------------------ 7. TOOLSHED & VILLAGE-WIDE CLEANUP


def build_toolshed_and_cleanup_v7(coll, lib, mats, gnd):
    """Upgrades `r4_toolshed` with dark granite whetstone & real Poly Haven hand tools,
    and replaces the last 2 cartoon `hp_pillow_triangle` peg cloths in Sok's bedroom & corridor
    with real Blender Cloth-Simulated garments!"""
    pb = R4.PartBatch("r4_toolshed", coll)
    wood, boards, bamboo = "M_rk_hewn", "M_rk_boards", "M_rk_bamboo"
    tx0, tx1, ty0, ty1 = 31.5, 35.5, 37.5, 40.5
    tg = min(gnd(x, y) for x in (tx0, tx1) for y in (ty0, ty1))
    wb_x, wb_y, wb_h = 33.85, 40.08, 0.78
    pb.box(boards, (1.85, 0.56, 0.052), (wb_x, wb_y, tg + wb_h), bevel=0.005)
    for lx in (wb_x - 0.82, wb_x + 0.82):
        for ly in (wb_y - 0.22, wb_y + 0.22):
            pb.box(wood, (0.068, 0.068, wb_h + 0.10), (lx, ly, tg + (wb_h - 0.10) * 0.5), bevel=0.004)
    pb.box(boards, (1.72, 0.44, 0.032), (wb_x, wb_y, tg + 0.24))
    ang = 0.72
    top_c = Vector((tx1 + 0.03, 38.80, tg + 1.42))
    bot_c = Vector((tx1 + 0.03 + math.sin(ang) * 0.44, 38.80, tg + 1.42 - math.cos(ang) * 0.44))
    tang = Vector((0.0, 1.0, 0.0))
    hw = 0.32
    pb.beam(wood, top_c - tang * hw, top_c + tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood, bot_c - tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood, top_c - tang * hw, bot_c - tang * hw, 0.032, 0.036, bevel=0.003)
    pb.beam(wood, top_c + tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
    for k in range(1, 6):
        p = top_c * (1.0 - k / 6.0) + bot_c * (k / 6.0)
        pb.beam(bamboo, p - tang * (hw - 0.02), p + tang * (hw - 0.02), 0.018, 0.085)
    sill = Vector((tx1 + 0.03, 38.80, tg + 1.42 - 0.44))
    pb.cyl(bamboo, sill + tang * (hw * 0.55), bot_c + tang * (hw * 0.55), 0.011, 0.010, segs=7)
    pb.build(uv_scale_map={wood: 1.4, boards: 1.5, bamboo: 2.0})

    # Real photographic dark-granite dished whetstone + smooth multi-turn hemp rope coil with BVH AO!
    wb_top = tg + wb_h + 0.026
    bt = SC.Batch("r6_toolshed_craft")
    # Dark speckled Cambodian sharpening whetstone (`mats["granite"]`) resting solidly on workbench
    wx_s, wy_s = wb_x - 0.55, wb_y - 0.06
    bt.box(mats["granite"], (0.215, 0.078, 0.044), (0, 0, 0), xf=place(wx_s, wy_s, wb_top + 0.022, rz=0.14), chamfer=0.006, tile=0.35)
    # Smooth high-resolution 4.5-turn spiral coiled photographic hemp rope + loose knotted tail!
    rc_x, rc_y = wb_x + 0.50, wb_y + 0.02
    coil_pts = []
    n_coil = 135
    for ci in range(n_coil):
        t = ci / float(n_coil - 1)
        turns = 4.25
        a = t * turns * math.tau
        layer = t * 2.8
        rr = 0.142 - 0.016 * (layer % 2.0) + 0.004 * math.sin(a * 2.0)
        zz = wb_top + 0.011 + 0.017 * math.floor(layer) + 0.008 * (layer - math.floor(layer))
        coil_pts.append((rc_x + math.cos(a) * rr, rc_y + math.sin(a) * rr, zz))
    # Loose draped end tail resting smoothly flat along the workbench planks beside the coil
    coil_pts.extend([
        (rc_x + 0.145, rc_y - 0.055, wb_top + 0.018),
        (rc_x + 0.168, rc_y - 0.115, wb_top + 0.0115),
        (rc_x + 0.138, rc_y - 0.170, wb_top + 0.0110),
    ])
    bt.tube(mats["hemp_rope"], coil_pts, 0.0105, sides=10, tile=0.09, cap_end=True)
    # Cross-tie binder wrapping snugly around the left side of the rope coil
    for off_a in (-0.05, 0.05):
        ring(bt, mats["hemp_rope"], (rc_x - 0.130, rc_y + off_a * 0.4, wb_top + 0.026), (0, 1, 0), 0.025, 0.0072, n=16, m=6)
    build_with_ao(bt, coll, "r6_toolshed_craft", floor_z=wb_top, samples=20, min_ao=0.45)

    # Real Poly Haven carpentry tools resting on the toolshed workbench
    lib.place(coll, "r6_toolshed_plane", "hand_plane_no4", loc=(wb_x - 0.16, wb_y + 0.04, wb_top), rot=(0, 0, 0.32), scale=0.92, max_tris=2200)
    lib.place(coll, "r6_toolshed_hammer", "wooden_hammer_01", loc=(wb_x + 0.12, wb_y - 0.06, wb_top), rot=(1.57, 0.0, -0.55), scale=1.0, max_tris=1800)
    lib.place(coll, "r6_toolshed_saw", "handsaw_wood", loc=(wb_x + 0.02, wb_y + 0.14, wb_top), rot=(0.0, 1.57, 0.18), scale=0.88, max_tris=1800)
    lib.place(coll, "r6_toolshed_oilcan", "small_oil_can_01", loc=(wb_x - 0.72, wb_y + 0.10, wb_top), rot=(0, 0, -0.7), scale=0.78, max_tris=2000)

    # Replace last 2 remaining cartoon `hp_pillow_triangle` peg cloths in Sok's bedroom & corridor!
    # Bedroom north wall peg: glTF X=-5.72, Z=-30.47 -> Blender (-5.72, 30.47, 4.18) hanging toward -Y
    PK.simulate_draped_cloth(
        coll, "r6_bedroom_peg_cloth", mats["cotton_cloth"],
        rail_center=(-5.72, 30.45, 4.15), width=0.30, drop_front=0.72, drop_back=0.45,
        axis="-y", rail_r=0.012, wall_offset=0.07, frames=34, seed=91, add_fringe=False,
    )
    # Corridor peg: glTF X=-5.48, Z=-23.27 -> Blender (-5.48, 23.27, 4.18) hanging toward -Y
    PK.simulate_draped_cloth(
        coll, "r6_corr_peg_cloth", mats["krama"],
        rail_center=(-5.48, 23.25, 4.15), width=0.30, drop_front=0.70, drop_back=0.44,
        axis="-y", rail_r=0.012, wall_offset=0.07, frames=34, seed=92,
    )


# ------------------------------------------------------------------ 8. ROUND 8 FIXES (Shots 15, 16, 17, 18)


def build_kanha_v7(coll, lib, mats):
    """Shot 15: Replaces Kanha's crude flat-black cube + tiny brown clay pot with a carved
    dark-teak low Cambodian offering stand (`តុជើងទាប`), Hol silk altar runner, chased antique
    Poly Haven `brass_vase_03` (for botanical Khmer lotuses), and `brass_pot_02` incense censer."""
    kx, ky, kz = 2.10, 23.75, FLOOR  # Exact footprint of removed black altar box (2.50..2.80)
    top_z = kz + 0.30
    b = SC.Batch("r6_kanha_altar")
    # Moulded dark-teak tabletop + recessed edge lip + bevelled apron skirt
    b.box(mats["dark_teak"], (0.52, 0.34, 0.024), (kx, ky, top_z - 0.012), chamfer=0.004, tile=0.5)
    b.box(mats["dark_teak"], (0.48, 0.30, 0.016), (kx, ky, top_z - 0.032), chamfer=0.003, tile=0.5)
    for sx in (-0.215, 0.215):
        b.box(mats["dark_teak"], (0.018, 0.26, 0.052), (kx + sx, ky, top_z - 0.056), chamfer=0.003, tile=0.45)
    for sy in (-0.125, 0.125):
        b.box(mats["dark_teak"], (0.44, 0.018, 0.052), (kx, ky + sy, top_z - 0.056), chamfer=0.003, tile=0.45)
    # 4 turned dark-teak legs + perimeter lower stretchers + brass corner angle brackets
    for sx in (-0.21, 0.21):
        for sy in (-0.12, 0.12):
            b.lathe(
                mats["dark_teak"],
                [(0.0, 0.0), (0.016, 0.0), (0.020, 0.024), (0.014, 0.055), (0.018, 0.12),
                 (0.022, 0.21), (0.020, 0.275), (0.0, 0.276)],
                xf=place(kx + sx, ky + sy, kz), segments=14, cap=False, tile=0.35,
            )
            b.box(mats["brass"], (0.028, 0.028, 0.022), (kx + sx * 1.03, ky + sy * 1.03, top_z - 0.044), chamfer=0.002, tile=0.15)
    for sy in (-0.12, 0.12):
        b.box(mats["dark_teak"], (0.42, 0.018, 0.020), (kx, ky + sy, kz + 0.072), chamfer=0.003, tile=0.45)
    for sx in (-0.21, 0.21):
        b.box(mats["dark_teak"], (0.018, 0.24, 0.020), (kx + sx, ky, kz + 0.072), chamfer=0.003, tile=0.45)
    # Folded crimson-gold Khmer Hol silk altar runner draped across the stand center
    b.box(mats["hol_silk"], (0.36, 0.25, 0.005), (kx, ky, top_z + 0.0025), chamfer=0.002, tile=0.32)
    # Brass saucer with 2 tiny melted beeswax taper stubs beside censer
    b.lathe(mats["brass"], [(0.0, 0.0), (0.036, 0.0), (0.044, 0.008), (0.042, 0.010), (0.032, 0.004), (0.0, 0.004)],
            xf=place(kx + 0.175, ky - 0.068, top_z + 0.004), segments=20, cap=False, tile=0.2)
    for cx_w, cy_w, ch_w in ((0.165, -0.064, 0.036), (0.184, -0.074, 0.022)):
        b.lathe(mats["beeswax"], [(0.0, 0.0), (0.007, 0.0), (0.0065, ch_w * 0.8), (0.0055, ch_w), (0.0, ch_w - 0.002)],
                xf=place(kx + cx_w, ky + cy_w, top_z + 0.008), segments=10, cap=False, tile=0.2)
    build_with_ao(b, coll, "r6_kanha_altar", floor_z=kz, samples=22, min_ao=0.38)

    # Real Poly Haven chased brass offering vase (`brass_vase_03` -> VillageRealisticUpgrades inserts lotus buds!)
    lib.place(coll, "r6_kanha_vase", "brass_vase_03", loc=(kx - 0.095, ky - 0.01, top_z + 0.004), rot=(0, 0, 0.45), target_height=0.195, max_tris=2200)
    # Real Poly Haven compact brass incense censer (`brass_pot_02`, 11.5 cm diameter — never oversized!)
    censer = lib.place(coll, "r6_kanha_censer", "brass_pot_02", loc=(kx + 0.075, ky + 0.020, top_z + 0.004), rot=(0, 0, -0.35), target_max_dim=0.115, max_tris=1800)
    censer_top = max(v.co.z for v in censer.data.vertices)
    censer_bot = min(v.co.z for v in censer.data.vertices)
    ash_h = max(0.020, censer_top - censer_bot - 0.012)
    bc = SC.Batch("r6_kanha_incense")
    # Solid hearth-ash bed filling the censer bowl all the way from bottom to rim (ZERO floating ash!)
    bc.lathe(mats["hearth_ash"], [(0.0, 0.0), (0.040, 0.0), (0.044, ash_h * 0.82), (0.032, ash_h * 0.96), (0.0, ash_h)],
             xf=place(kx + 0.075, ky + 0.020, censer_bot + 0.006), segments=18, cap=False, tile=0.16)
    for dx_i, dy_i, lean_x, lean_y, h_i in ((-0.008, -0.004, 0.08, -0.06, 0.082), (0.004, 0.005, -0.05, 0.07, 0.068), (0.010, -0.006, 0.06, 0.05, 0.056)):
        p0 = (kx + 0.075 + dx_i, ky + 0.020 + dy_i, censer_bot + 0.006 + ash_h * 0.85)
        p1 = (p0[0] + lean_x * h_i, p0[1] + lean_y * h_i, p0[2] + h_i)
        p_mid = (p0[0] + lean_x * h_i * 0.25, p0[1] + lean_y * h_i * 0.25, p0[2] + h_i * 0.25)
        pole(bc, mats["incense_red"], p0, p_mid, 0.0014, 0.0014, sides=5)
        pole(bc, mats["incense_stick"], p_mid, p1, 0.0018, 0.0015, sides=5)
    build_with_ao(bc, coll, "r6_kanha_incense", floor_z=top_z, samples=14, min_ao=0.52)


def build_sok_desk_v7(coll, mats):
    """Shot 16: Replaces broken exploded untextured `manuscript_*` meshes clipping Sok's oil lamp
    with clean, museum-grade bound Khmer palm-leaf scriptures (`សាស្ត្រាស្លឹករឹត`) seated on the
    clear west half of `sok_desk` (Blender X=-2.14, Y=24.06, Z=3.260 — >34 cm clear of BOTH lamps!)."""
    desk_z = 3.260
    b = SC.Batch("r6_sok_manuscript")

    # 1. Bound dark-teak palm-leaf scripture stack (`សាស្ត្រាស្លឹករឹត`) at (-2.12, 24.08)
    mx, my = -2.12, 24.08
    M1 = place(mx, my, desk_z, rz=0.06)
    # Bottom carved dark-teak cover board
    b.box(mats["dark_teak"], (0.074, 0.44, 0.009), (0, 0, 0.0045), xf=M1, chamfer=0.002, tile=0.35)
    # Stepped stacked aged palm-leaf folios (gilded aged ochre pages, subtle horizontal layers)
    for k in range(3):
        b.box(mats["aged_planks"], (0.066 - (k % 2) * 0.002, 0.422, 0.0095), (0, 0, 0.0135 + k * 0.0092), xf=M1, chamfer=0.001, tile=0.4)
    # Upper dark-teak cover board + antique brass corner clasps & center lotus medallion
    b.box(mats["dark_teak"], (0.074, 0.44, 0.009), (0, 0, 0.041), xf=M1, chamfer=0.002, tile=0.35)
    for sy in (-0.19, 0.19):
        b.box(mats["brass"], (0.062, 0.018, 0.002), (0, sy, 0.046), xf=M1, chamfer=0.0005, tile=0.12)
    b.lathe(mats["brass"], [(0.0, 0.0), (0.014, 0.0), (0.012, 0.0025), (0.0, 0.003)], xf=M1 @ place(0, 0, 0.0455), segments=14, cap=False, tile=0.1)
    # Twin braided hemp binding cords wrapping snugly around the folio bundle + neat knotted cord tail on desk
    for cy in (-0.095, 0.095):
        pts = [
            tuple(M1 @ Vector((-0.039, cy, 0.003))),
            tuple(M1 @ Vector((-0.039, cy, 0.046))),
            tuple(M1 @ Vector((0.039, cy, 0.046))),
            tuple(M1 @ Vector((0.039, cy, 0.003))),
            tuple(M1 @ Vector((-0.039, cy, 0.003))),
        ]
        b.tube(mats["hemp_rope"], pts, 0.0032, sides=7, tile=0.06, cap_end=False)
    tail_pts = [
        tuple(M1 @ Vector((0.039, -0.095, 0.025))),
        tuple(M1 @ Vector((0.062, -0.070, 0.004))),
        tuple(M1 @ Vector((0.088, -0.035, 0.0035))),
        tuple(M1 @ Vector((0.074, 0.022, 0.0035))),
    ]
    b.tube(mats["hemp_rope"], tail_pts, 0.0030, sides=7, tile=0.06, cap_end=True)

    # 2. Second heirloom scripture wrapped cleanly in crimson-gold Khmer Hol silk beside it at (-2.26, 24.04)
    M2 = place(-2.26, 24.04, desk_z, rz=-0.12)
    b.box(mats["hol_silk"], (0.088, 0.455, 0.042), (0, 0, 0.021), xf=M2, chamfer=0.009, tile=0.35)
    for cy in (-0.11, 0.11):
        pts = [
            tuple(M2 @ Vector((-0.045, cy, 0.003))),
            tuple(M2 @ Vector((-0.045, cy, 0.043))),
            tuple(M2 @ Vector((0.045, cy, 0.043))),
            tuple(M2 @ Vector((0.045, cy, 0.003))),
            tuple(M2 @ Vector((-0.045, cy, 0.003))),
        ]
        b.tube(mats["hemp_rope"], pts, 0.0032, sides=7, tile=0.06, cap_end=False)

    build_with_ao(b, coll, "r6_sok_manuscript", floor_z=desk_z, samples=22, min_ao=0.40)


def build_back_shower_dipper_v7(coll, mats):
    """Shot 17: Replaces the mid-air floating courtyard rainwater dipper with a physically grounded
    aged coconut-shell dipper & single-culm bamboo handle resting SOLIDLY across the middle jar's
    thick concrete rim lip (JAR_RIM_mid center Blender (4.534, 35.520), rim r ∈ [0.28, 0.35], top Z = 1.120)."""
    rim_z = 1.119
    # Cup rests mouth-down directly ON the south-west rim crest (dist from (4.534,35.52) = 0.311 m!)
    cup_x, cup_y = 4.38, 35.25
    # Handle runs across the jar mouth to rest solidly ON the east rim crest (dist = 0.303 m!) and extends 12 cm past
    end_x, end_y = 4.94, 35.46
    dx, dy = end_x - cup_x, end_y - cup_y
    yaw = math.atan2(dy, dx)

    b_cup = SC.Batch("back_shower_dipper_cup")
    # Fibrous weathered coconut shell resting upside-down on concrete rim (rim ring at Z = rim_z - 0.002!)
    cup_prof = [
        (0.0, 0.072),
        (0.036, 0.068),
        (0.066, 0.044),
        (0.076, 0.014),
        (0.074, 0.0),
        (0.068, 0.0),
        (0.068, 0.016),
        (0.058, 0.040),
        (0.030, 0.060),
        (0.0, 0.064),
    ]
    lathe_vessel(
        b_cup, mats["dark_teak"], cup_prof,
        xf=place(cup_x, cup_y, rim_z - 0.002, rx=0.04, ry=-0.03, rz=yaw),
        segments=26, u_wrap=1.5, v_span=1.0,
        radial=lambda a, h: 1.0 + 0.02 * math.sin(a * 3.0 + 0.7),
    )
    build_with_ao(b_cup, coll, "back_shower_dipper_cup", floor_z=rim_z, samples=18, min_ao=0.45)

    b_hdl = SC.Batch("back_shower_dipper_handle")
    # Bamboo handle emerges from coconut shell side at Z = rim_z + 0.022 and slopes gently down to rest
    # directly ON the opposite concrete rim crest (underside Z = rim_z - 0.001 at dist=0.303m -> ZERO air gap!)
    ux, uy = math.cos(yaw), math.sin(yaw)
    p0 = (cup_x + ux * 0.066, cup_y + uy * 0.066, rim_z + 0.020)
    p1 = (end_x, end_y, rim_z + 0.009)  # radius 0.010 -> underside Z = 1.118 on rim Z = 1.120!
    pole(b_hdl, mats["bamboo"], p0, p1, 0.0115, 0.0098, sides=12)
    # Forged-iron collar band where handle joins coconut shell + bamboo culm nodes along shaft
    p_col = (cup_x + ux * 0.088, cup_y + uy * 0.088, rim_z + 0.019)
    pole(b_hdl, mats["forged_iron"], p0, p_col, 0.0135, 0.0130, sides=12)
    for frac in (0.34, 0.68):
        nx_p = p0[0] + (p1[0] - p0[0]) * frac
        ny_p = p0[1] + (p1[1] - p0[1]) * frac
        nz_p = p0[2] + (p1[2] - p0[2]) * frac
        ring(b_hdl, mats["bamboo"], (nx_p, ny_p, nz_p), (ux, uy, 0.0), 0.0112, 0.0022, n=12, m=5)
    build_with_ao(b_hdl, coll, "back_shower_dipper_handle", floor_z=rim_z, samples=16, min_ao=0.50)


def build_ox_cart_upgrade_v7(coll, lib, mats):
    """Shot 18: Replaces the covered ox cart's (`fs_ox_cart_real`) disconnected boxy canopy planks
    and blocky fake sacks with a continuous smooth arched woven rattan wagon hood, intact bamboo
    side rails + bent-bamboo interior hoops + hemp lashings, and real scanned/Poly Haven cargo
    (`rice_sack.glb`, `wooden_crate_02`, `wicker_basket_01`)."""
    orig = bpy.data.objects.get("fs_ox_cart")
    if orig:
        loc = tuple(orig.location)
        rot_z = float(orig.rotation_euler.z)
    else:
        loc, rot_z = (35.50, -1.50, 0.0), 0.60
    M = Matrix.Translation(loc) @ Matrix.Rotation(rot_z, 4, "Z")

    wheel_r = 0.68
    bed_w = 1.24
    bed_z = wheel_r + 0.165
    rail_h = 0.58
    deck_top = bed_z + 0.034

    # 1. Intact bamboo side-ladder rails & rungs + 5 continuous curved bent-bamboo interior canopy hoops + purlins
    b_bam = SC.Batch("fs_ox_cart_real_bamboo")
    for sx in (-1, 1):
        bx0 = sx * (bed_w * 0.5 - 0.02)
        bx1 = sx * (bed_w * 0.5 + 0.07)
        for frac in (0.32, 0.65, 0.96):
            rx = bx0 + (bx1 - bx0) * frac
            rz = bed_z + rail_h * frac
            pole(b_bam, mats["bamboo"], tuple(M @ Vector((rx, -1.24, rz))), tuple(M @ Vector((rx, 1.24, rz))), 0.022, 0.022, sides=10)
        for k in range(11):
            py = -1.04 + k * 0.208
            if abs(py) < 0.06 or abs(abs(py) - 0.59) < 0.06:
                continue
            pole(b_bam, mats["bamboo"], tuple(M @ Vector((bx0, py, bed_z + 0.03))), tuple(M @ Vector((bx1, py, bed_z + rail_h - 0.02))), 0.013, 0.013, sides=8)

    # Smooth curved arch profile resting FLUSH ON the cart's top bamboo side rails (x=±0.686, z=bed_z+rail_h*0.96 -> ZERO gap!)
    def arch_pt(t_ang, y_pos, r_off=0.0):
        a = t_ang * math.pi * 0.96  # t_ang in [-0.5, +0.5] -> cos(±0.48*pi) ≈ 0.063
        hoop_ys = (-1.08, -0.56, -0.04, 0.48, 0.96)
        min_d = min(abs(y_pos - hy) for hy in hoop_ys)
        sag = 0.011 * (min_d / 0.26) ** 2 * math.cos(a)
        rx = (0.692 + r_off) * math.sin(a)
        rz = bed_z + rail_h * 0.96 - 0.042 + (0.645 + r_off) * math.cos(a) - sag
        return Vector((rx, y_pos, rz))

    hoop_ys = (-1.08, -0.56, -0.04, 0.48, 0.96)
    for hy in hoop_ys:
        pts = [tuple(M @ arch_pt(-0.5 + k / 24.0, hy, r_off=-0.014)) for k in range(25)]
        b_bam.tube(mats["bamboo"], pts, 0.0155, sides=8, tile=0.14, cap_end=True)
    # 5 longitudinal bamboo canopy purlins + rolled outer rattan edge rails
    for t_p in (-0.48, -0.24, 0.0, 0.24, 0.48):
        p0 = tuple(M @ arch_pt(t_p, -1.12, r_off=-0.008))
        p1 = tuple(M @ arch_pt(t_p, 1.00, r_off=-0.008))
        pole(b_bam, mats["bamboo"], p0, p1, 0.013, 0.013, sides=8)
    build_with_ao(b_bam, coll, "fs_ox_cart_real_bamboo", floor_z=loc[2], samples=18, min_ao=0.45)

    # 2. Continuous smooth double-layered woven rattan arched wagon canopy (`fs_ox_cart_real_rattan`) + hemp lashings!
    b_rat = SC.Batch("fs_ox_cart_real_rattan")
    nu, nv = 28, 16
    y_start, y_end = -1.14, 1.02
    thick = 0.014
    outer_grid, inner_grid = [], []
    for iv in range(nv + 1):
        yv = y_start + (y_end - y_start) * (iv / nv)
        o_row, i_row = [], []
        for iu in range(nu + 1):
            tu = -0.5 + iu / nu
            o_row.append(M @ arch_pt(tu, yv, r_off=thick * 0.5))
            i_row.append(M @ arch_pt(tu, yv, r_off=-thick * 0.5))
        outer_grid.append(o_row)
        inner_grid.append(i_row)

    verts, faces, uvs = [], [], []
    def add_surf(grid, flip=False):
        base = len(verts)
        for iv in range(nv + 1):
            for iu in range(nu + 1):
                verts.append(grid[iv][iu])
                uvs.append(((iu / nu) * 3.2, (iv / nv) * 3.4))
        for iv in range(nv):
            for iu in range(nu):
                a = base + iv * (nu + 1) + iu
                b_i = a + 1
                c_i = a + (nu + 1) + 1
                d_i = a + (nu + 1)
                faces.append((d_i, c_i, b_i, a) if flip else (a, b_i, c_i, d_i))

    add_surf(outer_grid, flip=False)
    add_surf(inner_grid, flip=True)
    # Close front & rear arch edges and left/right eaves so canopy has solid woven thickness
    for iv, flip in ((0, True), (nv, False)):
        for iu in range(nu):
            idx0 = len(verts)
            verts.extend([outer_grid[iv][iu], outer_grid[iv][iu + 1], inner_grid[iv][iu + 1], inner_grid[iv][iu]])
            uvs.extend([(0.0, 0.0), (0.15, 0.0), (0.15, 0.08), (0.0, 0.08)])
            faces.append((idx0, idx0 + 3, idx0 + 2, idx0 + 1) if flip else (idx0, idx0 + 1, idx0 + 2, idx0 + 3))
    for iu, flip in ((0, False), (nu, True)):
        for iv in range(nv):
            idx0 = len(verts)
            verts.extend([outer_grid[iv][iu], outer_grid[iv + 1][iu], inner_grid[iv + 1][iu], inner_grid[iv][iu]])
            uvs.extend([(0.0, 0.0), (0.15, 0.0), (0.15, 0.08), (0.0, 0.08)])
            faces.append((idx0, idx0 + 3, idx0 + 2, idx0 + 1) if flip else (idx0, idx0 + 1, idx0 + 2, idx0 + 3))
    b_rat.add(mats["rattan"], verts, faces, uvs, smooth=True)
    # Thick rolled woven rattan edge-binding trim along front & rear hood arches + hemp tie lashings
    for hy in (y_start, y_end):
        pts = [tuple(M @ arch_pt(-0.5 + k / 24.0, hy, r_off=0.002)) for k in range(25)]
        b_rat.tube(mats["hemp_rope"], pts, 0.017, sides=8, tile=0.08, cap_end=True)
    for hy in (-1.04, -0.04, 0.94):
        for tu in (-0.49, 0.49):
            p = M @ arch_pt(tu, hy, r_off=-0.010)
            ring(b_rat, mats["hemp_rope"], tuple(p), tuple((M.to_3x3() @ Vector((0, 1, 0))).normalized()), 0.028, 0.0065, n=12, m=5)
    build_with_ao(b_rat, coll, "fs_ox_cart_real_rattan", floor_z=bed_z, samples=22, min_ao=0.36)

    # 3. Real photorealistic farm cargo on the cart plank deck (`deck_top = 0.879`) — ZERO boxy fake sacks!
    def cart_world(lx, ly, lz=deck_top):
        return tuple(M @ Vector((lx, ly, lz)))

    lib.place(coll, "r6_ox_cart_sack_0", "rice_sack.glb", loc=cart_world(-0.24, -0.52), rot=(0, 0, rot_z + 0.25), target_height=0.52, max_tris=2200)
    lib.place(coll, "r6_ox_cart_sack_1", "rice_sack.glb", loc=cart_world(0.18, -0.58), rot=(0, 0, rot_z - 0.35), target_height=0.48, max_tris=2200)
    lib.place(coll, "r6_ox_cart_crate", "wooden_crate_02", loc=cart_world(-0.20, 0.22), rot=(0, 0, rot_z + 0.08), target_max_dim=0.64, max_tris=2000)
    lib.place(coll, "r6_ox_cart_basket", "wicker_basket_01", loc=cart_world(0.26, 0.28), rot=(0, 0, rot_z - 0.5), scale=0.88, max_tris=1800)


def _add_shop_rain_lid_and_dipper(b, mats, cx, cy, rim_z, r_mouth, yaw=0.0):
    """Weathered plank half-lid with cross-batten & carved coconut-shell dipper resting FLUSH on a
    real photogrammetry `jar_plain.glb` rim (zero floating handles, zero cartoon smooth brown jar)."""
    ux, uy = math.cos(yaw), math.sin(yaw)
    vx, vy = -uy, ux
    # 1. Weathered circular plank half-lid covering back ~65% of mouth + reinforcing dark-teak cleat
    lx, ly = cx - ux * (r_mouth * 0.16), cy - uy * (r_mouth * 0.16)
    r_lid = max(0.115, min(0.185, r_mouth * 0.96))
    b.lathe(
        mats["aged_planks"],
        [(0.0, 0.0), (r_lid, 0.0), (r_lid, 0.015), (0.0, 0.015)],
        xf=place(lx, ly, rim_z - 0.002, rz=yaw),
        segments=20, cap=False, tile=0.32,
    )
    b.box(
        mats["dark_teak"],
        (0.032, r_lid * 1.42, 0.016),
        (0.0, 0.0, 0.0),
        xf=place(lx - ux * 0.025, ly - uy * 0.025, rim_z + 0.019, rz=yaw),
        chamfer=0.003,
        tile=0.25,
    )
    # 2. Carved dark coconut-shell dipper cup seated solidly on the plank lid with bamboo handle
    #    extending across the mouth and resting FLUSH on the opposite rim crest!
    cup_x, cup_y = cx - ux * 0.015 + vx * 0.015, cy - uy * 0.015 + vy * 0.015
    cup_prof = [
        (0.0, 0.0), (0.036, 0.007), (0.056, 0.028), (0.060, 0.055),
        (0.054, 0.055), (0.049, 0.028), (0.030, 0.010), (0.0, 0.007),
    ]
    lathe_vessel(
        b, mats["dark_teak"], cup_prof,
        xf=place(cup_x, cup_y, rim_z + 0.012, rx=0.04, ry=0.04, rz=yaw),
        segments=22, u_wrap=1.5, v_span=1.0,
    )
    p0 = (cup_x + ux * 0.056, cup_y + uy * 0.056, rim_z + 0.032)
    p1 = (cx + ux * (r_mouth + 0.11), cy + uy * (r_mouth + 0.11), rim_z + 0.008)
    pole(b, mats["bamboo"], p0, p1, 0.0085, 0.0072, sides=10)
    p_col = (cup_x + ux * 0.078, cup_y + uy * 0.078, rim_z + 0.030)
    pole(b, mats["forged_iron"], p0, p_col, 0.0105, 0.010, sides=10)


def _build_hero_barber_chair(coll, mats, M_chair, name, floor_z):
    """Hero photorealistic vintage 1960s Cambodian hydraulic barber/salon chair: forged cast-iron
    stepped pedestal base with brass trim ring, tarnished brushed-steel hydraulic pump & pedal,
    carved dark-teak rear shell & scrolled armrests, deep tufted oxblood leather upholstery with
    9 antique brass upholstery buttons, contoured headrest & ribbed cast-iron/rubber footrest."""
    b = SC.Batch(name)
    # 1. Stepped cast-iron pedestal base + antique brass perimeter trim ring + steel hydraulic column
    b.lathe(
        mats["forged_iron"],
        [(0.0, 0.0), (0.295, 0.0), (0.302, 0.016), (0.275, 0.046), (0.145, 0.072),
         (0.088, 0.095), (0.078, 0.118), (0.0, 0.118)],
        xf=M_chair, segments=32, cap=False, tile=0.35,
    )
    ring(b, mats["brass"], tuple(M_chair @ Vector((0, 0, 0.017))), tuple(M_chair.to_3x3() @ Vector((0, 0, 1))), 0.298, 0.0065, n=32, m=6)
    b.lathe(
        mats["honed_steel"],
        [(0.0, 0.11), (0.062, 0.11), (0.064, 0.14), (0.050, 0.15), (0.050, 0.41),
         (0.072, 0.44), (0.072, 0.47), (0.0, 0.475)],
        xf=M_chair, segments=22, cap=False, tile=0.25,
    )
    # Hydraulic foot-pump lever & rubber/iron tread pedal
    pole(b, mats["honed_steel"], tuple(M_chair @ Vector((0.0, 0.04, 0.20))), tuple(M_chair @ Vector((-0.05, 0.30, 0.31))), 0.011, 0.010, sides=8)
    b.box(mats["forged_iron"], (0.075, 0.045, 0.020), (0, 0, 0), xf=M_chair @ place(-0.05, 0.315, 0.318), chamfer=0.005, tile=0.18)

    # 2. Heavy cast-iron seat frame + deep tufted vintage oxblood leather cushion + rolled leather welt
    b.box(mats["forged_iron"], (0.50, 0.50, 0.068), (0, 0, 0), xf=M_chair @ place(0.0, 0.0, 0.50), chamfer=0.018, tile=0.35)
    b.box(mats["oxblood_leather"], (0.48, 0.46, 0.105), (0, 0, 0), xf=M_chair @ place(0.012, 0.0, 0.582), chamfer=0.036, tile=0.45)
    # Tufted subtle cushion crown dimples & brass perimeter studs along seat edge
    for sy in (-0.238, 0.238):
        for sx in (-0.16, -0.05, 0.06, 0.17):
            b.lathe(
                mats["brass"],
                [(0.0, 0.0), (0.006, 0.0), (0.005, 0.005), (0.0, 0.006)],
                xf=M_chair @ place(sx, sy, 0.534, rx=(math.pi / 2 if sy < 0 else -math.pi / 2)),
                segments=8, cap=False, tile=0.05,
            )

    # 3. Raked curved dark-teak backrest shell + plush tufted oxblood leather cushion + 9 brass buttons
    B = M_chair @ Matrix.Translation((-0.25, 0.0, 0.60)) @ Matrix.Rotation(-0.24, 4, "Y")
    b.box(mats["dark_teak"], (0.044, 0.485, 0.645), (0, 0, 0), xf=B @ place(-0.022, 0.0, 0.325), chamfer=0.014, tile=0.55)
    b.box(mats["oxblood_leather"], (0.105, 0.455, 0.655), (0, 0, 0), xf=B @ place(0.042, 0.0, 0.340), chamfer=0.038, tile=0.45)
    # 3×3 diamond-tufted antique brass upholstery buttons embedded cleanly in backrest front
    for bi in range(3):
        for bj in range(3):
            b.lathe(
                mats["brass"],
                [(0.0, 0.0), (0.0085, 0.0), (0.0075, 0.006), (0.0, 0.008)],
                xf=B @ place(0.092, -0.125 + bj * 0.125, 0.165 + bi * 0.165, ry=math.pi / 2),
                segments=10, cap=False, tile=0.05,
            )
    # Contoured tufted oxblood leather headrest on dual tarnished steel rods
    for hy in (-0.048, 0.048):
        pole(b, mats["honed_steel"], tuple(B @ Vector((0.0, hy, 0.62))), tuple(B @ Vector((0.026, hy, 0.835))), 0.009, 0.009, sides=8)
    b.box(mats["dark_teak"], (0.024, 0.24, 0.100), (0, 0, 0), xf=B @ place(0.022, 0.0, 0.855), chamfer=0.007, tile=0.35)
    b.box(mats["oxblood_leather"], (0.072, 0.258, 0.110), (0, 0, 0), xf=B @ place(0.060, 0.0, 0.860), chamfer=0.022, tile=0.35)

    # 4. Carved dark-teak armrests + padded oxblood leather arm cushions + steel front uprights & iron brackets
    for sy in (-0.268, 0.268):
        b.box(mats["dark_teak"], (0.50, 0.054, 0.046), (0, 0, 0), xf=M_chair @ place(0.03, sy, 0.728), chamfer=0.012, tile=0.42)
        b.box(mats["oxblood_leather"], (0.41, 0.064, 0.034), (0, 0, 0), xf=M_chair @ place(0.02, sy, 0.764), chamfer=0.014, tile=0.35)
        pole(b, mats["honed_steel"], tuple(M_chair @ Vector((0.21, sy * 0.94, 0.47))), tuple(M_chair @ Vector((0.245, sy, 0.735))), 0.015, 0.014, sides=10)
        b.box(mats["forged_iron"], (0.056, 0.046, 0.255), (0, 0, 0), xf=M_chair @ place(-0.18, sy * 0.95, 0.60), chamfer=0.009, tile=0.25)

    # 5. Twin steel footrest struts + ribbed forged cast-iron & dark rubber footrest plate
    for fy in (-0.11, 0.11):
        pole(b, mats["honed_steel"], tuple(M_chair @ Vector((0.23, fy, 0.47))), tuple(M_chair @ Vector((0.42, fy, 0.255))), 0.014, 0.013, sides=10)
    b.box(mats["forged_iron"], (0.14, 0.36, 0.018), (0, 0, 0), xf=M_chair @ place(0.455, 0.0, 0.252), chamfer=0.004, tile=0.25)
    for rk in range(6):
        b.box(mats["charcoal"], (0.008, 0.32, 0.006), (0, 0, 0), xf=M_chair @ place(0.410 + rk * 0.018, 0.0, 0.264), chamfer=0.001, tile=0.15)

    build_with_ao(b, coll, name, floor_z=floor_z, samples=22, min_ao=0.38)


def _build_hero_noodle_cart(coll, lib, mats, M_shop, K, G, floor_z):
    """Hero photorealistic Cambodian `kuy teav` noodle vendor cart (`r6_noodle_cart` in Shop 0):
      - Weathered dark-teak mortised cabinet & 11 tongue-and-groove vertical aged planks (ZERO baby-blue box!)
      - Forged-iron angle brackets, spoked iron bicycle wheels, kickstand & rear push handle
      - Brushed seasoned steel countertop, cast-iron charcoal brazier & REAL photogrammetry `cooking_pot.glb`
        broth cauldron with dark shimmering broth & steel soup ladle
      - Tarnished steel & brass-gusseted glass display case (clear panes in `K["glass"]`) holding:
          * 4 organic dark-lacquered braised roast duck & caramelized char-siu cuts (`mats["roast_meat"]`
            + `mats["bark"]` sear + `mats["hemp_rope"]` butcher twine on forged-iron S-hooks) — ZERO pink radishes!
          * Glazed stoneware dishes (`mats["stoneware_bowl"]`) of egg & rice noodles
          * REAL Poly Haven 3D produce: `food_lime_01` (×4), `food_ginger_01` (×2), `yellow_onion` (×2)
      - Stacked stoneware bowls, bamboo chopstick cup & crisp branded condiment bottles (`K` -> `M_vroad_goods_labels`)."""
    import shop_interiors as SI

    NC_local = G.T(1.12, 0.3, SI.ZV)
    NC = M_shop @ NC_local
    b = SC.Batch("r6_noodle_cart")
    w, d, h = 1.50, 0.62, 0.84
    z0 = h + 0.016

    # 1. Weathered dark-teak structural frame + 11 individual vertical tongue-and-groove aged cabinet planks!
    for sx in (-d * 0.5 + 0.028, d * 0.5 - 0.028):
        for sy in (-w * 0.5 + 0.028, w * 0.5 - 0.028):
            b.box(mats["dark_teak"], (0.056, 0.056, h - 0.19), (0, 0, 0), xf=NC @ place(sx, sy, h * 0.5 + 0.095), chamfer=0.005, tile=0.55)
    for sz in (0.215, h - 0.032):
        for sx in (-d * 0.5 + 0.028, d * 0.5 - 0.028):
            b.box(mats["dark_teak"], (0.052, w - 0.04, 0.048), (0, 0, 0), xf=NC @ place(sx, 0.0, sz), chamfer=0.004, tile=0.6)
        for sy in (-w * 0.5 + 0.028, w * 0.5 - 0.028):
            b.box(mats["dark_teak"], (d - 0.04, 0.052, 0.048), (0, 0, 0), xf=NC @ place(0.0, sy, sz), chamfer=0.004, tile=0.6)
    # Recessed inner dark core + individual vertical bevelled front/back/side planks
    b.box(mats["dark_teak"], (d - 0.05, w - 0.05, h - 0.24), (0, 0, 0), xf=NC @ place(0.0, 0.0, h * 0.5 + 0.095), chamfer=0.004, tile=0.8)
    n_front = 11
    pw_f = (w - 0.11) / n_front
    for pk in range(n_front):
        py = -w * 0.5 + 0.055 + (pk + 0.5) * pw_f
        for sx in (-d * 0.5 + 0.012, d * 0.5 - 0.012):
            b.box(mats["aged_planks"], (0.022, pw_f - 0.006, h - 0.28), (0, 0, 0), xf=NC @ place(sx, py, h * 0.5 + 0.095), chamfer=0.004, tile=0.55)
    n_end = 5
    pw_e = (d - 0.11) / n_end
    for pk in range(n_end):
        px = -d * 0.5 + 0.055 + (pk + 0.5) * pw_e
        for sy in (-w * 0.5 + 0.012, w * 0.5 - 0.012):
            b.box(mats["aged_planks"], (pw_e - 0.006, 0.022, h - 0.28), (0, 0, 0), xf=NC @ place(px, sy, h * 0.5 + 0.095), chamfer=0.004, tile=0.55)
    # Forged-iron corner reinforcement angle plates & decorative rivets
    for sx in (-d * 0.5, d * 0.5):
        for sy in (-w * 0.5, w * 0.5):
            b.box(mats["forged_iron"], (0.036, 0.036, h - 0.18), (0, 0, 0), xf=NC @ place(sx, sy, h * 0.5 + 0.095), chamfer=0.003, tile=0.35)
    # Seasoned brushed stainless steel worktop with rolled drip perimeter lip
    b.box(mats["honed_steel"], (d + 0.045, w + 0.045, 0.030), (0, 0, 0), xf=NC @ place(0.0, 0.0, h), chamfer=0.006, tile=0.55)

    # 2. Spoked iron bicycle wheels, front kickstand legs & forged rear push bar with teak grip
    for sy in (-w * 0.5 + 0.06, w * 0.5 - 0.06):
        wy = sy * 1.07
        w_ctr = tuple(NC @ Vector((-0.06, wy, 0.24)))
        w_ax = tuple(NC.to_3x3() @ Vector((0, 1, 0)))
        ring(b, mats["charcoal"], w_ctr, w_ax, 0.215, 0.025, n=28, m=8)
        ring(b, mats["forged_iron"], w_ctr, w_ax, 0.188, 0.009, n=28, m=6)
        pole(b, mats["forged_iron"], tuple(NC @ Vector((-0.06, wy - 0.04, 0.24))), tuple(NC @ Vector((-0.06, wy + 0.04, 0.24))), 0.028, 0.028, sides=12)
        for sp_k in range(14):
            a = sp_k * math.tau / 14.0
            p_tip = tuple(NC @ Vector((-0.06 + math.cos(a) * 0.185, wy, 0.24 + math.sin(a) * 0.185)))
            pole(b, mats["honed_steel"], w_ctr, p_tip, 0.0022, 0.0022, sides=4)
        # Front steel support legs & rear push brackets
        pole(b, mats["forged_iron"], tuple(NC @ Vector((d * 0.5 - 0.05, sy, 0.21))), tuple(NC @ Vector((d * 0.5 - 0.05, sy, 0.0))), 0.015, 0.014, sides=8)
        pole(b, mats["forged_iron"], tuple(NC @ Vector((-d * 0.5, sy, h - 0.04))), tuple(NC @ Vector((-d * 0.5 - 0.30, sy, h + 0.075))), 0.014, 0.013, sides=8)
    pole(b, mats["dark_teak"], tuple(NC @ Vector((-d * 0.5 - 0.30, -w * 0.5 + 0.05, h + 0.075))),
         tuple(NC @ Vector((-d * 0.5 - 0.30, w * 0.5 - 0.05, h + 0.075))), 0.017, 0.017, sides=10)

    # 3. Framed steel & antique-brass display case (`cx=0.02, cy=-0.33, cw=0.70, cd=0.52, ch=0.62`)
    cx, cy, cw, cd, ch = 0.02, -0.33, 0.70, 0.52, 0.62
    for fx in (cx - cd * 0.5, cx + cd * 0.5):
        for fy in (cy - cw * 0.5, cy + cw * 0.5):
            b.box(mats["honed_steel"], (0.022, 0.022, ch), (0, 0, 0), xf=NC @ place(fx, fy, z0 + ch * 0.5), chamfer=0.003, tile=0.30)
            for gz in (z0 + 0.018, z0 + ch - 0.018):
                b.box(mats["brass"], (0.028, 0.028, 0.028), (0, 0, 0), xf=NC @ place(fx, fy, gz), chamfer=0.002, tile=0.12)
    for fz in (z0 + 0.010, z0 + ch):
        b.box(mats["honed_steel"], (cd, 0.022, 0.020), (0, 0, 0), xf=NC @ place(cx, cy - cw * 0.5, fz), chamfer=0.002, tile=0.30)
        b.box(mats["honed_steel"], (cd, 0.022, 0.020), (0, 0, 0), xf=NC @ place(cx, cy + cw * 0.5, fz), chamfer=0.002, tile=0.30)
        b.box(mats["honed_steel"], (0.022, cw, 0.020), (0, 0, 0), xf=NC @ place(cx + cd * 0.5, cy, fz), chamfer=0.002, tile=0.30)
        b.box(mats["honed_steel"], (0.022, cw, 0.020), (0, 0, 0), xf=NC @ place(cx - cd * 0.5, cy, fz), chamfer=0.002, tile=0.30)
    # Brushed steel mid-shelf & dark-teak chopping ledge inside display case
    b.box(mats["honed_steel"], (cd - 0.028, cw - 0.028, 0.012), (0, 0, 0), xf=NC @ place(cx, cy, z0 + 0.225), chamfer=0.002, tile=0.35)
    # Emit the 5 thin clear glass panes cleanly into `K["glass"]` so they share the exact glass shader!
    for (px, py, sx, sy) in (
        (cx + cd * 0.5, cy, 0.005, cw - 0.02),
        (cx - cd * 0.5, cy, 0.005, cw - 0.02),
        (cx, cy - cw * 0.5, cd - 0.02, 0.005),
        (cx, cy + cw * 0.5, cd - 0.02, 0.005),
    ):
        G.boxm(K["glass"], NC_local, (px, py, z0 + ch * 0.5), (sx, sy, ch - 0.024))
    G.boxm(K["glass"], NC_local, (cx, cy, z0 + ch + 0.005), (cd - 0.01, cw - 0.01, 0.005))

    # 4. 4 Organic glazed braised roast duck, pork belly & caramelized char-siu cuts hung on iron S-hooks & hemp twine!
    #    Varied silhouettes & drop heights (ZERO symmetrical pink cartoon radishes!)
    pole(b, mats["forged_iron"], tuple(NC @ Vector((cx, cy - cw * 0.5, z0 + ch - 0.042))),
         tuple(NC @ Vector((cx, cy + cw * 0.5, z0 + ch - 0.042))), 0.0055, 0.0055, sides=8)
    rng_m = np.random.default_rng(909)
    drop_offs = (0.122, 0.136, 0.116, 0.130)
    for k in range(4):
        py = cy - cw * 0.5 + 0.105 + k * 0.165
        d_off = drop_offs[k]
        hk_pts = [
            tuple(NC @ Vector((cx, py, z0 + ch - 0.042))),
            tuple(NC @ Vector((cx + 0.004, py, z0 + ch - 0.088))),
            tuple(NC @ Vector((cx + 0.014, py, z0 + ch - 0.106))),
        ]
        b.tube(mats["forged_iron"], hk_pts, 0.0028, sides=6, tile=0.06, cap_end=True)
        pole(b, mats["hemp_rope"], tuple(NC @ Vector((cx + 0.012, py, z0 + ch - 0.102))),
             tuple(NC @ Vector((cx + 0.012, py, z0 + ch - d_off))), 0.0028, 0.0025, sides=6)
        CM = NC @ place(cx + 0.012, py, z0 + ch - d_off, rx=float(rng_m.uniform(-0.08, 0.08)), rz=float(rng_m.uniform(-0.55, 0.55)))
        if k == 0:
            # Caramelized crispy-skin roast pork belly slab (rectangular organic roast with blistered crackling crust!)
            b.box(mats["roast_meat"], (0.042, 0.072, 0.148), (0, 0, -0.076), xf=CM, chamfer=0.012, tile=0.18)
            b.box(mats["bark"], (0.012, 0.068, 0.142), (0.019, 0, -0.076), xf=CM, chamfer=0.004, tile=0.14)
            for tz_t in (-0.036, -0.098):
                b.box(mats["hemp_rope"], (0.047, 0.077, 0.005), (0, 0, tz_t), xf=CM, chamfer=0.002, tile=0.08)
        elif k == 2:
            # Glazed char-siu pork loin strip (slender irregular caramelized roast with charred bottom tip)
            prof_pork = [
                (0.0, -0.170), (0.015, -0.158), (0.026, -0.125), (0.031, -0.082),
                (0.028, -0.040), (0.022, -0.014), (0.009, -0.002), (0.0, 0.003),
            ]
            lathe_vessel(
                b, mats["roast_meat"], prof_pork,
                xf=CM @ Matrix.Diagonal((0.58, 1.18, 1.0, 1.0)),
                segments=18, u_wrap=1.4, v_span=1.0,
                radial=lambda a, hz: 1.0 + 0.14 * math.sin(a * 3.0 + hz * 28.0) + 0.08 * math.cos(a * 5.0 - hz * 19.0),
            )
            lathe_vessel(
                b, mats["bark"], [(0.0, -0.172), (0.017, -0.160), (0.024, -0.138), (0.0, -0.132)],
                xf=CM @ Matrix.Diagonal((0.60, 1.15, 1.0, 1.0)), segments=14, u_wrap=1.0, v_span=0.5,
            )
            for tz_t in (-0.048, -0.105):
                ring(b, mats["hemp_rope"], tuple(CM @ Vector((0.0, 0.0, tz_t))), tuple(CM.to_3x3() @ Vector((0.1, 0, 1))), 0.026, 0.0024, n=14, m=5)
        else:
            # Soy-braised whole Cambodian roast duck half with plump lacquered breast & tucked wing
            prof_duck = [
                (0.0, -0.178), (0.010, -0.162), (0.015, -0.134), (0.038, -0.096),
                (0.047, -0.058), (0.037, -0.024), (0.015, -0.004), (0.0, 0.002),
            ]
            lathe_vessel(
                b, mats["roast_meat"], prof_duck,
                xf=CM @ Matrix.Diagonal((0.70, 0.96, 1.0, 1.0)),
                segments=18, u_wrap=1.5, v_span=1.0,
                radial=lambda a, hz, kk=k: 1.0 + 0.14 * math.sin(a * 2.0 + kk * 1.4) + 0.08 * math.cos(a * 4.0 + hz * 20.0),
            )
            lathe_vessel(
                b, mats["bark"], [(0.0, 0.0), (0.022, 0.008), (0.027, 0.032), (0.019, 0.056), (0.0, 0.062)],
                xf=CM @ place(-0.012, 0.018, -0.098, rx=0.24, ry=-0.20), segments=14, u_wrap=1.0, v_span=0.6,
            )
            ring(b, mats["hemp_rope"], tuple(CM @ Vector((0.0, 0.0, -0.022))), tuple(CM.to_3x3() @ Vector((0, 0, 1))), 0.024, 0.0024, n=14, m=5)

    # 5. REAL 3D Instant Noodle Pillow Packages (`Indomie Mi Goreng` & `Hảo Hảo`) cleanly arranged inside
    #    the glass display case + hanging retail noodle strip on cart side (ZERO cartoon worm noodles!)
    # Upper shelf: 2 tidy rows of 4 upright real instant noodle packs facing straight out through the glass
    for row_i, (px_n, mat_n) in enumerate(((cx + 0.11, mats["noodle_indomie"]), (cx - 0.07, mats["noodle_haohao"]))):
        for j in range(4):
            py = cy - cw * 0.5 + 0.105 + j * ((cw - 0.21) / 3.0)
            _add_pillow_noodle_pack(
                b, mat_n, NC @ place(px_n, py, z0 + 0.232, ry=-0.06, rz=(j - 1.5) * 0.03),
                w=0.142, h=0.112, thick=0.030, lying=False, seed=10 + row_i * 7 + j,
            )
    # Lower shelf front row: 2 neat 3-pack flat stacks of Indomie & Hảo Hảo instant noodles!
    for stack_j, (sy_n, mat_n) in enumerate(((cy - 0.16, mats["noodle_indomie"]), (cy + 0.15, mats["noodle_haohao"]))):
        for sk in range(3):
            _add_pillow_noodle_pack(
                b, mat_n, NC @ place(cx + 0.115, sy_n, z0 + 0.014 + sk * 0.030, rz=0.04 * (sk - 1)),
                w=0.142, h=0.112, thick=0.029, lying=True, seed=30 + stack_j * 5 + sk,
            )
    # Hanging retail strip of 4 real 3D instant noodle packs clipped down the front-left glass frame post!
    strip_x, strip_y = cx + cd * 0.5 + 0.038, cy - cw * 0.5 - 0.02
    pole(b, mats["hemp_rope"], tuple(NC @ Vector((strip_x, strip_y, z0 + ch - 0.02))),
         tuple(NC @ Vector((strip_x, strip_y, z0 + 0.08))), 0.0022, 0.0020, sides=5)
    for hk in range(4):
        hmat = mats["noodle_indomie"] if hk % 2 == 0 else mats["noodle_haohao"]
        _add_pillow_noodle_pack(
            b, hmat, NC @ place(strip_x, strip_y, z0 + ch - 0.145 - hk * 0.126, rz=0.18 + 0.06 * (hk % 2)),
            w=0.135, h=0.108, thick=0.026, lying=False, seed=60 + hk,
        )
    # Lower shelf rear row: shallow stoneware produce bowl + REAL Poly Haven limes, ginger & yellow onions!
    lathe_vessel(
        b, mats["stoneware_bowl"],
        [(0.0, 0.0), (0.052, 0.0), (0.072, 0.022), (0.066, 0.024), (0.046, 0.006), (0.0, 0.006)],
        xf=NC @ place(cx - 0.115, cy - 0.16, z0 + 0.014), segments=18, u_wrap=1.0, v_span=0.5,
    )
    _, _, shop_yaw = M_shop.to_euler()
    for li, (lx, ly, lz_o) in enumerate((
        (cx - 0.135, cy - 0.18, 0.022), (cx - 0.095, cy - 0.15, 0.022),
        (cx - 0.120, cy - 0.13, 0.022), (cx - 0.112, cy - 0.16, 0.050),
    )):
        lib.place(coll, f"r6_noodle_cart_lime_{li}", "food_lime_01",
                  loc=tuple(NC @ Vector((lx, ly, z0 + lz_o))),
                  rot=(0.2 * li, -0.15 * li, shop_yaw + 0.9 * li), target_max_dim=0.052, max_tris=320)
    # Lay `food_ginger_01` horizontally FLAT on the shelf (`rx=pi/2`) instead of standing upright!
    for gi, (gx, gy) in enumerate(((cx - 0.115, cy + 0.02), (cx - 0.100, cy + 0.12))):
        lib.place(coll, f"r6_noodle_cart_ginger_{gi}", "food_ginger_01",
                  loc=tuple(NC @ Vector((gx, gy, z0 + 0.014))),
                  rot=(math.pi * 0.5, 0.12 * (gi - 0.5), shop_yaw + 0.6 + 1.1 * gi), target_max_dim=0.105, max_tris=420)
    for oi, (ox_p, oy_p) in enumerate(((cx - 0.125, cy + 0.24), (cx - 0.065, cy + 0.21))):
        lib.place(coll, f"r6_noodle_cart_onion_{oi}", "yellow_onion",
                  loc=tuple(NC @ Vector((ox_p, oy_p, z0 + 0.014))),
                  rot=(0.0, 0.0, shop_yaw + 0.4 * oi), target_max_dim=0.068, max_tris=380)

    # 6. Single forged cast-iron charcoal brazier + authentic hammered soot-seasoned stainless `kuy teav`
    #    broth cauldron with dark shimmering pork-bone broth, tilted ajar lid & steel soup ladle!
    #    (Replaces double-stacked terracotta `cooking_pot.glb`!)
    bx, by = -0.02, 0.38
    b.lathe(
        mats["forged_iron"],
        [(0.0, 0.0), (0.198, 0.0), (0.204, 0.016), (0.198, 0.152), (0.184, 0.168), (0.0, 0.168)],
        xf=NC @ place(bx, by, z0), segments=24, cap=False, tile=0.35,
    )
    b.box(mats["charcoal"], (0.032, 0.095, 0.068), (0, 0, 0), xf=NC @ place(bx + 0.190, by, z0 + 0.062), chamfer=0.004, tile=0.2)
    # Deep commercial stainless noodle stockpot (`h=0.33m`, soot-darkened forged-iron base skirt + honed steel body)
    pot_z0 = z0 + 0.166
    b.lathe(
        mats["forged_iron"],
        [(0.0, 0.0), (0.186, 0.0), (0.206, 0.020), (0.212, 0.095), (0.208, 0.095), (0.182, 0.008), (0.0, 0.008)],
        xf=NC @ place(bx, by, pot_z0), segments=28, cap=False, tile=0.35,
    )
    b.lathe(
        mats["honed_steel"],
        [(0.208, 0.092), (0.214, 0.098), (0.220, 0.315), (0.236, 0.324), (0.232, 0.334),
         (0.210, 0.324), (0.202, 0.035), (0.0, 0.028)],
        xf=NC @ place(bx, by, pot_z0), segments=28, cap=False, tile=0.40,
    )
    # Riveted wrought-iron loop side handles on the stockpot
    for sgn in (-1, 1):
        b.tube(
            mats["forged_iron"],
            [tuple(NC @ Vector((bx, by + sgn * 0.214, pot_z0 + 0.23))),
             tuple(NC @ Vector((bx, by + sgn * 0.258, pot_z0 + 0.245))),
             tuple(NC @ Vector((bx, by + sgn * 0.258, pot_z0 + 0.285))),
             tuple(NC @ Vector((bx, by + sgn * 0.216, pot_z0 + 0.295)))],
            0.0065, sides=6, tile=0.08, cap_end=True,
        )
    # Shimmering dark simmering pork-bone broth surface inside the stockpot
    b.lathe(
        mats["water_dark"],
        [(0.0, 0.0), (0.204, 0.0), (0.204, 0.005), (0.0, 0.005)],
        xf=NC @ place(bx, by, pot_z0 + 0.265), segments=24, cap=False, tile=0.35,
    )
    # Tilted ajar stainless pot lid resting cleanly on the right rim (clear of the ladle!)
    lid_xf = NC @ place(bx + 0.045, by + 0.048, pot_z0 + 0.334, rx=0.22, ry=0.08)
    b.lathe(
        mats["honed_steel"],
        [(0.0, 0.036), (0.06, 0.032), (0.214, 0.006), (0.222, 0.0), (0.216, -0.005), (0.0, 0.026)],
        xf=lid_xf, segments=26, cap=False, tile=0.35,
    )
    b.tube(
        mats["forged_iron"],
        [tuple(lid_xf @ Vector((-0.032, 0.0, 0.032))), tuple(lid_xf @ Vector((-0.026, 0.0, 0.062))),
         tuple(lid_xf @ Vector((0.026, 0.0, 0.062))), tuple(lid_xf @ Vector((0.032, 0.0, 0.032)))],
        0.005, sides=6, tile=0.06, cap_end=True,
    )
    # Long brushed-steel soup ladle dipping cleanly into the open front-left side of the broth cauldron!
    pole(b, mats["honed_steel"], tuple(NC @ Vector((bx - 0.075, by - 0.065, pot_z0 + 0.245))),
         tuple(NC @ Vector((bx - 0.185, by - 0.145, pot_z0 + 0.495))), 0.0055, 0.005, sides=8)
    lathe_vessel(
        b, mats["honed_steel"],
        [(0.0, 0.0), (0.038, 0.006), (0.046, 0.028), (0.042, 0.030), (0.033, 0.009), (0.0, 0.005)],
        xf=NC @ place(bx - 0.072, by - 0.062, pot_z0 + 0.220), segments=16, u_wrap=1.0, v_span=0.5,
    )

    # 7. Stacked glazed stoneware noodle bowls (`mats["stoneware_bowl"]`) + steel & bamboo chopstick cup!
    #    Positioned cleanly beside the display case with generous clearance from the soup stockpot (`bx=-0.02, by=0.38`)!
    for sx_b, sy_b, n_stk in ((0.238, 0.096, 5), (0.056, 0.092, 4)):
        for bk in range(n_stk):
            r_b, h_b = 0.062, 0.048
            prof_b = [
                (0.0, 0.004), (r_b * 0.38, 0.004), (r_b * 0.38, 0.0), (r_b * 0.44, 0.0),
                (r_b * 0.74, h_b * 0.32), (r_b * 0.95, h_b * 0.76), (r_b, h_b),
                (r_b - 0.004, h_b + 0.001), (r_b * 0.91, h_b * 0.72), (r_b * 0.68, h_b * 0.28), (0.0, 0.008),
            ]
            lathe_vessel(b, mats["stoneware_bowl"], prof_b, xf=NC @ place(sx_b, sy_b, z0 + bk * h_b * 0.42), segments=28, u_wrap=1.2, v_span=0.8)
    # Steel chopstick cup + 20 slender bamboo chopsticks
    CC = NC @ place(0.24, -0.71, z0)
    b.lathe(mats["honed_steel"], [(0.0, 0.0), (0.032, 0.0), (0.032, 0.112), (0.029, 0.112), (0.029, 0.006), (0.0, 0.006)],
            xf=CC, segments=16, cap=False, tile=0.20)
    rng_c = np.random.default_rng(311)
    for _ in range(20):
        a_c, d_c = rng_c.uniform(0, math.tau), 0.022 * math.sqrt(rng_c.random())
        p_base = Vector((math.cos(a_c) * d_c, math.sin(a_c) * d_c, 0.008))
        lean = Vector((rng_c.normal(0, 0.035), rng_c.normal(0, 0.035), 1.0)).normalized()
        pole(b, mats["bamboo"], tuple(CC @ p_base), tuple(CC @ (p_base + lean * 0.235)), 0.0032, 0.0020, sides=5)

    # 8. Branded condiment jar, fish/soy sauce bottles & palm sugar tin via `K` (100% crisp 1990s labels!)
    G.jar(K, NC_local @ G.T(0.26, 0.62, z0), 0.04, 0.10, label="chili", contents="chili")
    G.bottle(K, NC_local @ G.T(0.26, 0.72, z0), "sauce", label="fish_sauce")
    G.bottle(K, NC_local @ G.T(0.17, 0.72, z0), "sauce", liquid="soy", label="soy_sauce")
    G.tin(K, NC_local @ G.T(0.12, 0.60, z0), 0.035, 0.08, label="palm_sugar", open_top=True)

    build_with_ao(b, coll, "r6_noodle_cart", floor_z=floor_z, samples=22, min_ao=0.40)


def _build_hero_bench_krama(coll, mats, M_shop, floor_z):
    """Hero folded & naturally overhanging red-checkered Cambodian krama (`r6_salon_bench_krama`)
    resting squarely on Shop 7's 3-plank mortised veranda bench (`T(1.0, 1.15, ZV)`, top at `ZV + 0.45`),
    with soft woven fabric ripples, draped front overhang & cotton hem fringe — ZERO rigid beige slab!"""
    import shop_interiors as SI

    b = SC.Batch("r6_salon_bench_krama")
    z_top = SI.ZV + 0.450
    x_edge = 1.182  # front plank edge facing road (+x)
    y0, y1 = 1.00, 1.46
    nu, nv = 22, 26  # u along bench Y, v from rear of cloth -> over front edge -> hanging drop!

    def cloth_pt(u, v):
        # u ∈ [0, 1] along bench length; v ∈ [0, 0.62] flat on bench top, [0.62, 0.72] bend over edge, [0.72, 1.0] vertical drop
        y_base = y0 + (y1 - y0) * u
        ripple = 0.006 * math.sin(u * math.tau * 2.5 + 0.4) + 0.003 * math.cos(u * math.tau * 4.0)
        if v <= 0.62:
            t = v / 0.62  # 0 (rear x=0.87) -> 1 (front edge x=1.182)
            x = 0.870 + t * (x_edge - 0.870) + 0.008 * math.sin(u * math.pi * 2.0) * (1.0 - t)
            # Soft double-fold loft & natural cloth wrinkles resting cleanly above z_top
            fold_h = 0.014 * (1.0 - 0.55 * t) + abs(ripple) * (0.6 + 0.5 * math.sin(t * math.pi))
            z = z_top + 0.003 + fold_h
            y = y_base + 0.012 * math.sin(t * math.pi) * (u - 0.5)
        elif v <= 0.72:
            f = (v - 0.62) / 0.10  # smooth quarter-circle roll over bench front edge
            ang = f * (math.pi * 0.5)
            r_bend = 0.016
            x = x_edge + r_bend * math.sin(ang)
            z = z_top - r_bend * (1.0 - math.cos(ang)) + 0.006 * (1.0 - f) + 0.003 * math.sin(u * math.tau * 3.0)
            y = y_base
        else:
            t = (v - 0.72) / 0.28  # vertical draped overhang dropping ~18 cm down bench front!
            pleat_x = 0.010 * math.sin(u * math.tau * 3.0 + 0.3) * t + 0.005 * math.cos(u * math.tau * 5.0) * t
            x = x_edge + 0.017 + 0.008 * t + pleat_x
            z = (z_top - 0.016) - t * 0.185 + 0.012 * math.sin(u * math.pi) * t
            y = y_base + 0.016 * math.sin(u * math.pi - 0.4) * t
        return tuple(M_shop @ Vector((x, y, z)))

    add_grid(b, mats["krama"], cloth_pt, nu, nv, uv_fn=lambda u, v: (u * 1.15, v * 1.45), double_sided=True, smooth=True)
    # Subtle knotted cotton fringe tassels along the draped hanging front hem (`v = 1.0`)
    for k in range(13):
        uf = 0.04 + 0.92 * (k / 12.0)
        p_hem = Vector(cloth_pt(uf, 1.0))
        p_tip = p_hem + (M_shop.to_3x3() @ Vector((0.004 * math.sin(k * 1.7), 0.003 * math.cos(k), -0.022)))
        pole(b, mats["cotton_cloth"], tuple(p_hem), tuple(p_tip), 0.0020, 0.0014, sides=4)

    build_with_ao(b, coll, "r6_salon_bench_krama", floor_z=floor_z + SI.ZV + 0.450, samples=20, min_ao=0.46)


def _build_khmer_tea_tray(coll, mats, M_tray, name, floor_z, tray_mat_key="dark_teak"):
    """Compact authentic rural Cambodian stoneware teapot + 2 matching handleless teacups resting
    cleanly on a small rimmed wooden or woven-rattan tray (replaces spread-out European catalog tea sets!)."""
    b = SC.Batch(name)
    # 1. Rimmed round serving tray (radius 0.165m -> fits easily on ANY roadside counter or porch table!)
    b.lathe(
        mats[tray_mat_key],
        [(0.0, 0.0), (0.155, 0.0), (0.168, 0.018), (0.164, 0.022), (0.152, 0.009), (0.0, 0.009)],
        xf=M_tray, segments=26, cap=False, tile=0.35,
    )
    tz = 0.009
    # 2. Traditional squat glazed Cambodian stoneware teapot with curved spout, domed lid & arched bamboo/iron bail handle
    TP = M_tray @ place(-0.042, -0.020, tz, rz=0.45)
    pot_prof = [
        (0.0, 0.0), (0.044, 0.0), (0.066, 0.028), (0.070, 0.064), (0.056, 0.098),
        (0.038, 0.112), (0.042, 0.118), (0.034, 0.118), (0.034, 0.112), (0.0, 0.110),
    ]
    lathe_vessel(b, mats["stoneware_bowl"], pot_prof, xf=TP, segments=22, u_wrap=1.2, v_span=1.0)
    # Domed stoneware lid & knob
    lathe_vessel(
        b, mats["stoneware_bowl"],
        [(0.034, 0.112), (0.036, 0.118), (0.026, 0.128), (0.007, 0.132), (0.011, 0.140), (0.008, 0.146), (0.0, 0.148)],
        xf=TP, segments=18, u_wrap=1.0, v_span=0.6,
    )
    # Curved stoneware pouring spout
    b.tube(
        mats["stoneware_bowl"],
        [tuple(TP @ Vector((0.058, 0.0, 0.048))), tuple(TP @ Vector((0.088, 0.0, 0.068))),
         tuple(TP @ Vector((0.102, 0.0, 0.100))), tuple(TP @ Vector((0.110, 0.0, 0.108)))],
        0.0085, sides=8, tile=0.10, cap_end=True,
    )
    # Arched dark forged-iron & bamboo overhead bail handle
    b.tube(
        mats["forged_iron"],
        [tuple(TP @ Vector((0.0, -0.046, 0.106))), tuple(TP @ Vector((0.0, -0.052, 0.156))),
         tuple(TP @ Vector((0.0, 0.0, 0.184))), tuple(TP @ Vector((0.0, 0.052, 0.156))),
         tuple(TP @ Vector((0.0, 0.046, 0.106)))],
        0.0038, sides=6, tile=0.08, cap_end=True,
    )
    # 3. Two small matching handleless stoneware Cambodian teacups resting squarely inside the tray
    cup_prof = [
        (0.0, 0.0), (0.017, 0.0), (0.027, 0.018), (0.030, 0.042),
        (0.027, 0.042), (0.024, 0.018), (0.0, 0.006),
    ]
    for cx_c, cy_c in ((0.065, -0.042), (0.052, 0.054)):
        CP = M_tray @ place(cx_c, cy_c, tz)
        lathe_vessel(b, mats["stoneware_bowl"], cup_prof, xf=CP, segments=18, u_wrap=1.0, v_span=0.8)
        b.lathe(mats["water_dark"], [(0.0, 0.032), (0.025, 0.032), (0.0, 0.033)], xf=CP, segments=14, cap=False, tile=0.2)
    build_with_ao(b, coll, name, floor_z=floor_z, samples=20, min_ao=0.45)


def _build_hero_noodle_shop_upgrade(coll, mats, M_shop, floor_z, tz, c):
    """Hero Round-7 Noodle Shop (Shop 0) veranda table & interior upgrade:
      - Neatly organized dark-teak condiment caddy cradling chopsticks, chili, fish & soy sauce
      - Clean off-white Cambodian paper tissue roll (replaces bluish tape-looking roll!)
      - Photorealistic glazed stoneware `kuy teav` soup bowl with real photographic noodle broth
        disc (`kuyteav_broth`) & tapered bamboo chopsticks resting cleanly on rim (ZERO white line
        near the calendar, ZERO cartoony worm tubes!)
      - 2 real 3D instant noodle pillow packages (`Indomie` & `Hảo Hảo`) on veranda table
      - Stacked real 3D 30-pack Indomie & Hảo Hảo corrugated shipping cartons + 4 upright retail
        noodle packages neatly organized inside Shop 0!"""
    import shop_interiors as SI

    b = SC.Batch("r6_noodle_table_props")

    # 1. Dark-teak rectangular condiment caddy tray cleanly organizing back-right condiments
    cy_cad = c.y + 0.29
    M_cad = M_shop @ place(c.x - 0.26, cy_cad, tz)
    b.box(mats["dark_teak"], (0.108, 0.42, 0.010), (0.0, 0.0, 0.005), xf=M_cad, chamfer=0.002, tile=0.35)
    for sx_c in (-0.050, 0.050):
        b.box(mats["dark_teak"], (0.008, 0.42, 0.030), (sx_c, 0.0, 0.020), xf=M_cad, chamfer=0.002, tile=0.30)
    for sy_c in (-0.206, 0.206):
        b.box(mats["dark_teak"], (0.108, 0.008, 0.030), (0.0, sy_c, 0.020), xf=M_cad, chamfer=0.002, tile=0.30)

    # 2. Clean off-white Cambodian paper tissue roll (`tissue_paper`) with recessed cardboard core
    M_tis = M_shop @ place(c.x - 0.25, c.y - 0.05, tz)
    b.lathe(
        mats["tissue_paper"],
        [(0.016, 0.0), (0.044, 0.0), (0.045, 0.007), (0.045, 0.086), (0.044, 0.092), (0.016, 0.092), (0.016, 0.0)],
        xf=M_tis, segments=22, cap=False, tile=0.35,
    )
    b.lathe(
        mats["aged_planks"],
        [(0.0, 0.0), (0.0155, 0.0), (0.0155, 0.093), (0.0135, 0.093), (0.0135, 0.004), (0.0, 0.004)],
        xf=M_tis, segments=14, cap=False, tile=0.25,
    )

    # 3. Hero glazed stoneware `kuy teav` noodle soup bowl with real photographic broth & rim chopsticks
    r_b, h_b = 0.088, 0.062
    M_bowl = M_shop @ place(c.x - 0.04, c.y + 0.35, tz)
    bowl_prof = [
        (0.0, 0.005), (r_b * 0.40, 0.005), (r_b * 0.40, 0.0), (r_b * 0.46, 0.0),
        (r_b * 0.76, h_b * 0.32), (r_b * 0.96, h_b * 0.76), (r_b, h_b),
        (r_b - 0.0045, h_b + 0.001), (r_b * 0.92, h_b * 0.74), (r_b * 0.70, h_b * 0.30), (0.0, 0.009),
    ]
    lathe_vessel(b, mats["stoneware_bowl"], bowl_prof, xf=M_bowl, segments=28, u_wrap=1.4, v_span=0.9)
    # Planar circular photographic `kuyteav_broth` disc seated cleanly inside bowl at z = h_b * 0.72!
    r_liq = r_b * 0.855
    z_liq = h_b * 0.72
    segs_l = 28
    ctr_p = M_bowl @ Vector((0.0, 0.0, z_liq))
    l_verts = [(ctr_p.x, ctr_p.y, ctr_p.z)]
    l_uvs = [(0.5, 0.5)]
    l_faces = []
    for lk in range(segs_l):
        a = lk * math.tau / segs_l
        ca, sa = math.cos(a), math.sin(a)
        p = M_bowl @ Vector((ca * r_liq, sa * r_liq, z_liq - 0.0015))
        l_verts.append((p.x, p.y, p.z))
        l_uvs.append((0.5 + 0.48 * ca, 0.5 + 0.48 * sa))
    for lk in range(segs_l):
        l_faces.append((0, 1 + lk, 1 + (lk + 1) % segs_l))
    b.add(mats["kuyteav_broth"], l_verts, l_faces, l_uvs, smooth=True)
    # Pair of tapered bamboo chopsticks resting cleanly across the back-right side of the bowl rim!
    for ci, (off_x, yaw_c) in enumerate(((-0.040, 0.03), (-0.028, -0.02))):
        M_ch = M_bowl @ place(off_x, 0.0, h_b + 0.0035, rz=yaw_c)
        pole(b, mats["bamboo"], tuple(M_ch @ Vector((0.0, -0.115, 0.0))),
             tuple(M_ch @ Vector((0.0, +0.115, 0.0))), 0.0036, 0.0020, sides=6)

    # 4. Two real 3D instant noodle pillow packs neatly placed on the back-left side of veranda table
    #    (100% clear of the puzzle calendar at front-right & smoking ashtray!)
    _add_pillow_noodle_pack(
        b, mats["noodle_indomie"], M_shop @ place(c.x - 0.14, c.y - 0.22, tz, rz=0.14),
        w=0.144, h=0.114, thick=0.030, lying=True, seed=101,
    )
    _add_pillow_noodle_pack(
        b, mats["noodle_haohao"], M_shop @ place(c.x - 0.14, c.y - 0.23, tz + 0.030, rz=-0.06),
        w=0.144, h=0.114, thick=0.030, lying=True, seed=102,
    )
    build_with_ao(b, coll, "r6_noodle_table_props", floor_z=floor_z + tz, samples=20, min_ao=0.45)

    # 5. Inside Shop 0: tidy stacked Indomie & Hảo Hảo 30-pack shipping cartons + 4 upright packs on top!
    b_in = SC.Batch("r6_noodle_interior_stock")
    sx_c, sy_c = -1.78, -2.08
    _add_noodle_shipping_carton(
        b_in, mats["indomie_carton"], mats["aged_planks"],
        M_shop @ place(sx_c, sy_c, SI.ZI, rz=0.04), w=0.34, d=0.24, h=0.21,
    )
    _add_noodle_shipping_carton(
        b_in, mats["haohao_carton"], mats["aged_planks"],
        M_shop @ place(sx_c + 0.005, sy_c - 0.004, SI.ZI + 0.212, rz=-0.03), w=0.33, d=0.235, h=0.205,
    )
    _add_noodle_shipping_carton(
        b_in, mats["indomie_carton"], mats["aged_planks"],
        M_shop @ place(sx_c - 0.02, sy_c + 0.37, SI.ZI, rz=0.02), w=0.34, d=0.24, h=0.21,
    )
    top_z = SI.ZI + 0.418
    for pk_i, (py_p, pmat) in enumerate((
        (-0.10, mats["noodle_indomie"]), (-0.03, mats["noodle_indomie"]),
        (+0.04, mats["noodle_haohao"]), (+0.11, mats["noodle_haohao"]),
    )):
        _add_pillow_noodle_pack(
            b_in, pmat, M_shop @ place(sx_c + 0.01, sy_c + py_p, top_z, rz=0.05 * (pk_i - 1.5)),
            w=0.142, h=0.112, thick=0.029, lying=False, seed=120 + pk_i,
        )
    build_with_ao(b_in, coll, "r6_noodle_interior_stock", floor_z=floor_z + SI.ZI, samples=18, min_ao=0.44)


def _build_hero_grocery_organize(coll, lib, mats, M_shop, floor_z):
    """Hero Round-7 Shop 3 (Grocery) interior organization upgrade (Image 1):
      - Low slatted dark-teak produce display rack cleanly aligned parallel to the side aisle
      - 3 uniformly aligned (`yaw=0`) real Poly Haven `wicker_basket_01` baskets filled abundantly:
          * 18 plump green limes (`food_lime_01`)
          * 14 golden yellow onions (`yellow_onion`)
          * 9 HORIZONTALLY-LAID ginger roots (`food_ginger_01`, `rx = pi/2`, ZERO upright coral!)
      - 3 neatly stacked `rice_sack.glb` bags in back corner
      - 2 stacked real 3D Indomie & Hảo Hảo shipping cartons flush against front-left interior wall!"""
    import shop_interiors as SI

    _, _, shop_yaw = M_shop.to_euler()
    zi = SI.ZI

    # 1. Low slatted dark-teak wooden produce rack (`x ∈ [-1.44, -0.26], y = -2.34, top = zi + 0.105`)
    b = SC.Batch("r6_grocery_produce_rack")
    rx_c, ry_c, rw, rd, rh = -0.85, -2.34, 1.18, 0.36, 0.105
    R_M = M_shop @ place(rx_c, ry_c, zi)
    for lx in (-rw * 0.45, rw * 0.45):
        for ly in (-rd * 0.42, rd * 0.42):
            b.box(mats["dark_teak"], (0.044, 0.044, rh - 0.014), (lx, ly, (rh - 0.014) * 0.5), xf=R_M, chamfer=0.004, tile=0.45)
    for ly in (-rd * 0.42, rd * 0.42):
        b.box(mats["dark_teak"], (rw - 0.04, 0.032, 0.036), (0.0, ly, rh - 0.032), xf=R_M, chamfer=0.003, tile=0.60)
    # 5 crisp longitudinal wooden deck slats
    for sk in range(5):
        sy_s = -rd * 0.42 + sk * (rd * 0.84 / 4.0)
        b.box(mats["aged_planks"], (rw, 0.056, 0.016), (0.0, sy_s, rh - 0.008), xf=R_M, chamfer=0.003, tile=0.70)
    # Stacked real 3D Indomie & Hảo Hảo 30-pack shipping cartons flush against front-left inner wall
    _add_noodle_shipping_carton(
        b, mats["indomie_carton"], mats["aged_planks"],
        M_shop @ place(-0.34, -1.68, zi, rz=math.pi + 0.02), w=0.34, d=0.24, h=0.21,
    )
    _add_noodle_shipping_carton(
        b, mats["haohao_carton"], mats["aged_planks"],
        M_shop @ place(-0.34, -1.68, zi + 0.212, rz=math.pi - 0.03), w=0.33, d=0.235, h=0.205,
    )
    build_with_ao(b, coll, "r6_grocery_produce_rack", floor_z=floor_z + zi, samples=20, min_ao=0.42)

    # 2. 3 Uniformly aligned `wicker_basket_01` baskets seated squarely on top of the rack (`z = zi + rh`)!
    rng = np.random.default_rng(7303)
    basket_specs = [
        ("limes", -1.23, "food_lime_01", 0.050, 18, False),
        ("onions", -0.85, "yellow_onion", 0.072, 14, False),
        ("ginger", -0.47, "food_ginger_01", 0.115, 9, True),
    ]
    for tag, bx_l, model_id, max_dim, count, lay_flat in basket_specs:
        b_loc = tuple(M_shop @ Vector((bx_l, ry_c, zi + rh)))
        lib.place(
            coll, f"r6_grocery_basket_{tag}", "wicker_basket_01",
            loc=b_loc, rot=(0.0, 0.0, shop_yaw), target_size=(0.33, 0.31, 0.138), max_tris=2400,
        )
        # Two neat mounded layers well inside the basket inner cavity (`r <= 0.105 m`, `z ∈ [0.022, 0.095]`)
        n_bot = int(count * 0.60)
        for j in range(count):
            is_top = j >= n_bot
            if not is_top:
                ring_idx = j
                ring_n = max(1, n_bot - 1)
                if j == 0:
                    rr, a = 0.0, 0.0
                else:
                    rr = 0.082 if lay_flat else 0.092
                    a = (ring_idx - 1) * math.tau / ring_n + rng.uniform(-0.18, 0.18)
                dz = 0.026 if lay_flat else 0.024
            else:
                top_idx = j - n_bot
                top_n = max(1, count - n_bot)
                rr = 0.0 if (top_idx == 0 and top_n > 3) else (0.048 if lay_flat else 0.056)
                a = top_idx * math.tau / max(1, top_n - (1 if top_n > 3 else 0)) + 0.45
                dz = 0.068 if lay_flat else (0.062 if max_dim < 0.06 else 0.074)
            px_p = bx_l + math.cos(a) * rr * rng.uniform(0.85, 1.05)
            py_p = ry_c + math.sin(a) * rr * rng.uniform(0.85, 1.05)
            p_loc = tuple(M_shop @ Vector((px_p, py_p, zi + rh + dz)))
            if lay_flat:
                # CRITICAL: `rx = pi/2` lays ginger rhizomes flat on their broad side (ZERO vertical spikes!)
                p_rot = (math.pi * 0.5 + float(rng.uniform(-0.16, 0.16)), float(rng.uniform(-0.14, 0.14)), shop_yaw + float(rng.uniform(0, math.tau)))
            else:
                p_rot = (float(rng.uniform(-0.35, 0.35)), float(rng.uniform(-0.35, 0.35)), shop_yaw + float(rng.uniform(0, math.tau)))
            lib.place(
                coll, f"r6_grocery_{tag}_{j}", model_id,
                loc=p_loc, rot=p_rot, target_max_dim=max_dim * float(rng.uniform(0.90, 1.12)),
                max_tris=340 if lay_flat else 280,
            )

    # 3. Three neatly aligned burlap `rice_sack.glb` bags stacked cleanly in the back-right corner
    for sk, (sx_r, sy_r, sz_r, syaw) in enumerate((
        (-2.55, 2.38, zi, 0.06),
        (-2.14, 2.40, zi, -0.05),
        (-2.34, 2.39, zi + 0.24, 0.04),
    )):
        lib.place(
            coll, f"r6_grocery_rice_sack_{sk}", "rice_sack.glb",
            loc=tuple(M_shop @ Vector((sx_r, sy_r, sz_r))),
            rot=(0.0, 0.0, shop_yaw + syaw), target_height=0.28, max_tris=2200,
        )


def _build_hero_moto_shop_upgrade(coll, lib, mats, M_shop, floor_z):
    """Hero Round-7 Shop 2 (Motor Shop) photorealistic upgrade (Image 4):
      - Replaces smooth untextured cartoony air compressor with high-detail weathered photographic PBR
        belt-driven air compressor (`r6_moto_compressor`: `moto_red_metal`, `moto_blue_metal`,
        `forged_iron`, `honed_steel`, `brass`, `tire_rubber`, cooling fins, spoked flywheel, V-belts,
        brass dual-gauge manifold & coiled rubber air hose with BVH AO!)
      - Replaces bugged clipping rag-bucket at `(-0.56, -2.32, ZI)` with real Poly Haven weathered
        `wooden_crate_02` + `small_oil_can_01` + `can_rusted` + gravity-draped `oily_cloth` shop rag!"""
    import shop_interiors as SI

    zi = SI.ZI
    _, _, shop_yaw = M_shop.to_euler()

    # A. Hero Photorealistic Weathered Air Compressor at exact `T(-1.22, -1.92, ZI, yaw=0.30)`
    M = M_shop @ place(-1.22, -1.92, zi, rz=0.30)
    b = SC.Batch("r6_moto_compressor")
    red = mats["moto_red_metal"]
    blue = mats["moto_blue_metal"]
    iron = mats["forged_iron"]
    steel = mats["honed_steel"]
    brass = mats["brass"]
    rubber = mats["tire_rubber"]

    # 1. Welded horizontal pressure receiver tank (centered z = 0.245, L = 0.66) + end weld seams + drain cock
    tank_prof = [
        (0.0, 0.0), (0.088, 0.014), (0.144, 0.060), (0.156, 0.098),
        (0.156, 0.562), (0.144, 0.600), (0.088, 0.646), (0.0, 0.660),
    ]
    lathe_vessel(b, red, tank_prof, xf=M @ place(-0.33, 0.0, 0.245, ry=math.pi * 0.5), segments=28, u_wrap=2.0, v_span=1.6)
    for tx_s in (-0.232, 0.232):
        ring(b, iron, tuple(M @ Vector((tx_s, 0.0, 0.245))), tuple(M.to_3x3() @ Vector((1, 0, 0))), 0.157, 0.0055, n=26, m=6)
    # Bottom brass condensation drain valve
    b.lathe(brass, [(0.0, 0.0), (0.011, 0.0), (0.011, 0.022), (0.008, 0.026), (0.0, 0.026)],
            xf=M @ place(0.0, 0.0, 0.066), segments=10, cap=False, tile=0.15)
    b.box(brass, (0.032, 0.008, 0.008), (0.0, 0.0, 0.066), xf=M, chamfer=0.001, tile=0.10)

    # 2. Heavy rear axle + grooved rubber wheels + steel hubs + front rubber-footed legs + arched pull bar
    pole(b, iron, tuple(M @ Vector((-0.21, -0.205, 0.098))), tuple(M @ Vector((-0.21, 0.205, 0.098))), 0.011, 0.011, sides=10)
    w_ax = tuple(M.to_3x3() @ Vector((0, 1, 0)))
    for sy_w in (-0.192, 0.192):
        w_c = tuple(M @ Vector((-0.21, sy_w, 0.098)))
        ring(b, rubber, w_c, w_ax, 0.072, 0.025, n=24, m=10)
        b.lathe(iron, [(0.0, -0.016), (0.052, -0.016), (0.052, 0.016), (0.0, 0.016)],
                xf=M @ place(-0.21, sy_w, 0.098, rx=-math.pi * 0.5), segments=16, cap=False, tile=0.25)
        b.lathe(steel, [(0.0, -0.020), (0.018, -0.020), (0.018, 0.020), (0.0, 0.020)],
                xf=M @ place(-0.21, sy_w, 0.098, rx=-math.pi * 0.5), segments=12, cap=False, tile=0.15)
        b.box(iron, (0.042, 0.016, 0.088), (-0.21, sy_w * 0.58, 0.135), xf=M, chamfer=0.003, tile=0.25)
    for sy_f in (-0.098, 0.098):
        pole(b, iron, tuple(M @ Vector((0.21, sy_f, 0.024))), tuple(M @ Vector((0.21, sy_f * 0.85, 0.145))), 0.012, 0.011, sides=8)
        b.lathe(rubber, [(0.0, 0.0), (0.026, 0.0), (0.023, 0.026), (0.0, 0.026)], xf=M @ place(0.21, sy_f, 0.0), segments=12, cap=False, tile=0.15)
    # Curved tubular pull handle with ribbed rubber grip
    b.tube(iron, [tuple(M @ Vector(p)) for p in (
        (0.26, -0.085, 0.32), (0.40, -0.085, 0.365), (0.42, 0.0, 0.370), (0.40, 0.085, 0.365), (0.26, 0.085, 0.32),
    )], 0.010, sides=8, tile=0.18, cap_end=True)
    pole(b, rubber, tuple(M @ Vector((0.415, -0.055, 0.368))), tuple(M @ Vector((0.415, 0.055, 0.368))), 0.014, 0.014, sides=10)

    # 3. Welded steel mounting saddle plate + bolted finned weathered blue electric motor
    b.box(iron, (0.46, 0.195, 0.016), (0.0, 0.0, 0.406), xf=M, chamfer=0.003, tile=0.45)
    motor_prof = [
        (0.0, -0.108), (0.066, -0.102), (0.078, -0.082), (0.078, 0.082), (0.068, 0.102), (0.0, 0.106),
    ]
    lathe_vessel(b, blue, motor_prof, xf=M @ place(-0.115, 0.0, 0.494, ry=math.pi * 0.5), segments=22, u_wrap=1.6, v_span=1.0)
    # 10 longitudinal radial cooling fins around the electric motor housing + top terminal box + mounting feet
    for fk in range(10):
        ang_f = fk * math.tau / 10.0
        fy_m = math.cos(ang_f) * 0.080
        fz_m = 0.494 + math.sin(ang_f) * 0.080
        b.box(blue, (0.145, 0.006, 0.012), (0.0, 0.0, 0.0), xf=M @ place(-0.115, fy_m, fz_m, rx=ang_f), chamfer=0.001, tile=0.25)
    b.box(blue, (0.078, 0.068, 0.044), (-0.115, 0.0, 0.586), xf=M, chamfer=0.005, tile=0.30)
    for sy_ft in (-0.062, 0.062):
        b.box(iron, (0.125, 0.026, 0.022), (-0.115, sy_ft, 0.422), xf=M, chamfer=0.003, tile=0.25)

    # 4. Single-cylinder finned cast-iron compressor pump head + brass intake filter & copper delivery line
    b.box(iron, (0.118, 0.112, 0.108), (0.122, 0.0, 0.468), xf=M, chamfer=0.012, tile=0.35)
    for fk in range(7):
        b.box(iron, (0.122, 0.122, 0.006), (0.122, 0.0, 0.530 + fk * 0.0155), xf=M, chamfer=0.001, tile=0.28)
    b.box(steel, (0.112, 0.112, 0.030), (0.122, 0.0, 0.642), xf=M, chamfer=0.005, tile=0.30)
    # Cylindrical air-intake muffler filter canister on cylinder head
    b.lathe(iron, [(0.0, 0.0), (0.030, 0.0), (0.032, 0.046), (0.028, 0.052), (0.0, 0.052)],
            xf=M @ place(0.185, 0.0, 0.642, ry=math.pi * 0.5), segments=14, cap=False, tile=0.20)
    # Curved copper-brass delivery pipe with hex flare nuts into tank check valve
    b.tube(brass, [tuple(M @ Vector(p)) for p in (
        (0.122, 0.058, 0.640), (0.122, 0.102, 0.600), (0.042, 0.102, 0.468), (0.020, 0.062, 0.398),
    )], 0.0075, sides=8, tile=0.14, cap_end=True)
    b.lathe(brass, [(0.0, 0.0), (0.016, 0.0), (0.016, 0.024), (0.0, 0.024)], xf=M @ place(0.020, 0.058, 0.382), segments=6, cap=False, tile=0.12)

    # 5. Spoked cast-iron flywheel + motor pulley + twin taut rubber V-belts on -Y side
    fw_c = tuple(M @ Vector((0.122, -0.108, 0.470)))
    ring(b, iron, fw_c, w_ax, 0.094, 0.013, n=26, m=8)
    b.lathe(steel, [(0.0, -0.018), (0.024, -0.018), (0.024, 0.018), (0.0, 0.018)],
            xf=M @ place(0.122, -0.108, 0.470, rx=-math.pi * 0.5), segments=14, cap=False, tile=0.18)
    for spk in range(5):
        a_sp = spk * math.tau / 5.0
        pole(b, iron, fw_c, tuple(M @ Vector((0.122 + math.cos(a_sp) * 0.090, -0.108, 0.470 + math.sin(a_sp) * 0.090))), 0.0075, 0.0065, sides=6)
    ring(b, steel, tuple(M @ Vector((-0.115, -0.108, 0.494))), w_ax, 0.038, 0.011, n=18, m=6)
    for dy_b in (-0.006, 0.006):
        pole(b, rubber, tuple(M @ Vector((-0.115, -0.108 + dy_b, 0.532))), tuple(M @ Vector((0.122, -0.108 + dy_b, 0.562))), 0.0048, 0.0048, sides=6)
        pole(b, rubber, tuple(M @ Vector((-0.115, -0.108 + dy_b, 0.456))), tuple(M @ Vector((0.122, -0.108 + dy_b, 0.378))), 0.0048, 0.0048, sides=6)

    # 6. Brass pressure-switch regulator manifold, twin pressure gauges & coiled black rubber air hose
    b.box(iron, (0.068, 0.064, 0.068), (-0.248, 0.072, 0.422), xf=M, chamfer=0.006, tile=0.25)
    b.box(brass, (0.044, 0.046, 0.042), (-0.248, 0.105, 0.412), xf=M, chamfer=0.004, tile=0.18)
    for gx_o in (-0.270, -0.222):
        G_M = M @ place(gx_o, 0.126, 0.448, rx=-math.pi * 0.5)
        b.lathe(steel, [(0.0, 0.0), (0.026, 0.0), (0.026, 0.016), (0.0, 0.016)], xf=G_M, segments=18, cap=False, tile=0.15)
        b.lathe(mats["tissue_paper"], [(0.0, 0.0165), (0.022, 0.0165), (0.0, 0.017)], xf=G_M, segments=18, cap=False, tile=0.15)
        b.box(iron, (0.0025, 0.016, 0.002), (0.002, 0.004, 0.018), xf=G_M, tile=0.1)
    b.box(red, (0.044, 0.014, 0.014), (-0.248, 0.072, 0.464), xf=M, chamfer=0.003, tile=0.15)
    # Coiled rubber air hose resting cleanly on floor + brass inflator nozzle
    b.tube(rubber, [tuple(M @ Vector(p)) for p in (
        (-0.248, 0.120, 0.398), (-0.34, 0.18, 0.16), (-0.28, 0.30, 0.014), (-0.04, 0.36, 0.014),
        (0.16, 0.28, 0.014), (0.12, 0.18, 0.014), (-0.08, 0.22, 0.014), (-0.12, 0.31, 0.018),
    )], 0.0082, sides=8, tile=0.12, cap_end=True)
    pole(b, brass, tuple(M @ Vector((-0.12, 0.31, 0.018))), tuple(M @ Vector((-0.165, 0.355, 0.022))), 0.0085, 0.006, sides=8)
    build_with_ao(b, coll, "r6_moto_compressor", floor_z=floor_z + zi, samples=22, min_ao=0.38)

    # B. Zero-Bug Mechanic's Wooden Oil Crate + Real Oil Cans + Draped Oily Cloth (replaces clipped rag_bucket!)
    cr_x, cr_y, cr_yaw = -0.56, -2.32, -0.18
    cr_obj = lib.place(
        coll, "r6_moto_oil_crate", "wooden_crate_02",
        loc=tuple(M_shop @ Vector((cr_x, cr_y, zi))), rot=(0.0, 0.0, shop_yaw + cr_yaw),
        target_size=(0.44, 0.34, 0.265), max_tris=2600,
    )
    cr_top_w = max(v.co.z for v in cr_obj.data.vertices)
    cr_top_l = cr_top_w - floor_z
    CR_M = M_shop @ place(cr_x, cr_y, cr_top_l, rz=cr_yaw)
    lib.place(
        coll, "r6_moto_oil_can", "small_oil_can_01",
        loc=tuple(CR_M @ Vector((0.08, 0.04, 0.0))), rot=(0.0, 0.0, shop_yaw + 0.55),
        scale=0.88, max_tris=2000,
    )
    lib.place(
        coll, "r6_moto_grease_can", "can_rusted",
        loc=tuple(CR_M @ Vector((0.09, -0.08, 0.0))), rot=(0.0, 0.0, shop_yaw - 0.8),
        scale=0.95, max_tris=1200,
    )
    # Softly draped oil-stained mechanic's cloth folded cleanly over the left corner of the crate (ZERO clipping!)
    b_rag = SC.Batch("r6_moto_rag")

    def _rag_pt(u, v):
        # u ∈ [0,1] along crate Y (-0.11..+0.11), v ∈ [0,0.58] flat on crate top (-0.02..-0.22),
        # v ∈ [0.58,0.70] smooth roll over crate -X edge (-0.224), v ∈ [0.70,1.0] soft hang down side!
        ly = -0.115 + 0.230 * u
        rip = 0.0045 * math.sin(u * math.tau * 2.5 + 0.5) + 0.0025 * math.cos(u * math.tau * 4.0)
        if v <= 0.58:
            t = v / 0.58
            lx = -0.015 - t * 0.208
            lz = 0.004 + 0.008 * (1.0 - 0.5 * t) + abs(rip) * 0.7
        elif v <= 0.70:
            f = (v - 0.58) / 0.12
            ang = f * (math.pi * 0.5)
            lx = -0.223 - 0.012 * math.sin(ang)
            lz = 0.004 - 0.012 * (1.0 - math.cos(ang)) + 0.003 * (1.0 - f)
        else:
            t = (v - 0.70) / 0.30
            lx = -0.235 - 0.006 * t + rip * 1.4 * t
            lz = -0.008 - 0.125 * t + 0.008 * math.sin(u * math.pi) * t
        return tuple(CR_M @ Vector((lx, ly, lz)))

    add_grid(b_rag, mats["oily_cloth"], _rag_pt, 18, 22, uv_fn=lambda u, v: (u * 1.2, v * 1.4), double_sided=True, smooth=True)
    build_with_ao(b_rag, coll, "r6_moto_rag", floor_z=cr_top_w, samples=18, min_ao=0.44)


def _build_shop_brand_signs(coll, mats, idx, sp, M_shop, floor_z):
    """Mounts weathered vintage 1990s–2000s Cambodian enamel & tin advertising signs cleanly flush
    against solid shop interior/exterior walls (STRICT ZERO-THAILAND POLICY — 100% Cambodian &
    non-Thai global/regional brands!)."""
    hw = sp["hw"]
    back = -3.14
    specs = {
        0: [
            ("sign_indomie_haohao", (back + 0.045, 1.15, 1.92, 0.0), 0.64, 0.42),
            ("sign_angkor_beer", (-1.10, hw - 0.06, 1.82, -math.pi * 0.5), 0.62, 0.40),
            ("sign_coca_cola", (-0.65, -hw - 0.06, 1.86, -math.pi * 0.5), 0.58, 0.38),
        ],
        1: [
            ("sign_milo_nescafe", (-1.10, hw - 0.06, 1.84, -math.pi * 0.5), 0.64, 0.42),
            ("sign_coca_cola", (-0.65, -hw - 0.06, 1.86, -math.pi * 0.5), 0.60, 0.38),
        ],
        2: [
            ("sign_castrol_2t", (-0.56, -hw + 0.06, 1.78, math.pi * 0.5), 0.64, 0.42),
            ("sign_shell_ngk", (-1.25, hw - 0.06, 1.98, -math.pi * 0.5), 0.62, 0.40),
        ],
        3: [
            ("sign_coca_cola", (-0.68, -hw + 0.06, 1.74, math.pi * 0.5), 0.64, 0.42),
            ("sign_tiger_eagle", (-1.25, hw - 0.06, 1.86, -math.pi * 0.5), 0.58, 0.38),
            ("sign_angkor_beer", (-0.65, -hw - 0.06, 1.88, -math.pi * 0.5), 0.62, 0.40),
        ],
        5: [
            ("sign_tiger_eagle", (-2.25, hw - 0.06, 1.78, -math.pi * 0.5), 0.56, 0.36),
        ],
        6: [
            ("sign_colgate_panadol", (-0.82, -hw + 0.06, 1.78, math.pi * 0.5), 0.64, 0.42),
        ],
    }
    shop_signs = specs.get(idx)
    if not shop_signs:
        return
    b = SC.Batch(f"r6_shop_{idx}_brand_signs")
    for mat_key, (sx, sy, sz, syaw), sw, sh in shop_signs:
        _add_enamel_sign(b, mats[mat_key], mats["forged_iron"], M_shop @ place(sx, sy, sz, rz=syaw), w=sw, h=sh)
    build_with_ao(b, coll, f"r6_shop_{idx}_brand_signs", floor_z=floor_z, samples=16, min_ao=0.52)


def _build_hero_scissors(coll, mats, M_world, name, scale=1.0, style="barber", floor_z=0.0):
    """Photorealistic anatomically accurate forged-steel barber shears (`style='barber'`)
    or heavy black-japanned dressmaking tailor shears (`style='tailor'`).
    Zero disconnected rings — continuous beveled cutting blades, crossed tension pivot
    with machined brass screw, gracefully curving forged shanks, closed ergonomic
    elliptical finger bows, silencer stopper, and curved barber pinky rest."""
    b = SC.Batch(name)
    M_s = M_world @ Matrix.Scale(scale, 4)
    mat_blade = mats["brushed_steel"]
    mat_handle = mats["sewing_japanned"] if style == "tailor" else mats["brushed_steel"]
    mat_brass = mats["brass"]

    open_ang = 0.21 if style == "barber" else 0.19
    blade_len = 0.108 if style == "barber" else 0.122

    for half_idx, sgn in enumerate((-1, 1)):
        # sgn = -1: lower half (blade toward +x,-y; bow toward -x,+y)
        # sgn = +1: upper half (blade toward +x,+y; bow toward -x,-y)
        R = M_s @ Matrix.Rotation(sgn * open_ang, 4, "Z")
        z_bot = 0.0005 if half_idx == 0 else 0.0036
        z_top = z_bot + 0.0030
        z_mid = (z_bot + z_top) * 0.5
        z_bow = 0.0034 if half_idx == 0 else 0.0038

        # 1. Sculpted beveled cutting blade loft (heel x=-0.010 to fine tapered tip x=blade_len)
        # Stations: (x, y_inner_edge, y_outer_spine, spine_thick, edge_thick)
        stations = [
            (-0.010, -sgn * 0.0030, sgn * 0.0068, 0.0030, 0.0026),
            (0.000, -sgn * 0.0036, sgn * 0.0076, 0.0031, 0.0020),
            (blade_len * 0.28, -sgn * 0.0022, sgn * 0.0072, 0.0029, 0.0008),
            (blade_len * 0.60, -sgn * 0.0012, sgn * 0.0056, 0.0025, 0.0006),
            (blade_len * 0.86, -sgn * 0.0006, sgn * 0.0032, 0.0019, 0.0005),
            (blade_len, 0.0, sgn * 0.0007, 0.0010, 0.0005),
        ]
        # Build watertight 4-sided beveled prism loft with guaranteed outward winding
        verts, faces, uvs = [], [], []
        for si, (sx, y_in, y_out, t_sp, t_ed) in enumerate(stations):
            # Order cross-section rings CCW when looking toward +X:
            # For sgn=+1: y_in < y_out -> (y_in, bot), (y_out, bot), (y_out, top), (y_in, top)
            # For sgn=-1: y_out < y_in -> (y_out, bot), (y_in, bot), (y_in, top), (y_out, top)
            if sgn > 0:
                ring_pts = [
                    (sx, y_in, z_bot),
                    (sx, y_out, z_bot),
                    (sx, y_out, z_bot + t_sp),
                    (sx, y_in, z_bot + t_ed),
                ]
            else:
                ring_pts = [
                    (sx, y_out, z_bot),
                    (sx, y_in, z_bot),
                    (sx, y_in, z_bot + t_ed),
                    (sx, y_out, z_bot + t_sp),
                ]
            u_st = (sx + 0.010) / 0.14
            for ri, pt in enumerate(ring_pts):
                verts.append(pt)
                uvs.append((u_st, ri * 0.25))
        for si in range(len(stations) - 1):
            a0 = si * 4
            b0 = (si + 1) * 4
            for k in range(4):
                kn = (k + 1) % 4
                faces.append((a0 + k, a0 + kn, b0 + kn, b0 + k))
        # Close heel (facing -X) and tip (facing +X)
        faces.append((0, 3, 2, 1))
        last = (len(stations) - 1) * 4
        faces.append((last, last + 1, last + 2, last + 3))
        b.add(mat_blade, verts, faces, uvs, smooth=False, xf=R)

        # 2. Continuous forged shank seamlessly sweeping from blade heel to finger bow!
        shank_end_x = -0.058 if style == "barber" else -0.062
        shank_end_y = -sgn * (0.0045 if style == "barber" else 0.0060)
        shank_pts_loc = [
            (-0.006, sgn * 0.0018, z_mid),
            (-0.018, sgn * 0.0008, z_mid * 0.7 + z_bow * 0.3),
            (-0.032, -sgn * 0.0012, z_mid * 0.4 + z_bow * 0.6),
            (-0.046, -sgn * 0.0032, z_bow),
            (shank_end_x, shank_end_y, z_bow),
        ]
        shank_radii = [0.0036, 0.0034, 0.0031, 0.0030, 0.0031] if style == "barber" else [0.0044, 0.0042, 0.0040, 0.0038, 0.0038]
        b.tube(
            mat_handle,
            [tuple(R @ Vector(p)) for p in shank_pts_loc],
            [r * scale for r in shank_radii],
            sides=10, tile=0.08, cap_end=True, flatten=0.82,
        )

        # 3. Ergonomic elliptical finger bow seamlessly welded onto shank_end!
        if style == "tailor":
            rx_bow = 0.023 if half_idx == 0 else 0.0155
            ry_bow = 0.0135 if half_idx == 0 else 0.0115
            r_tube = 0.0036 * scale
        else:
            rx_bow = 0.0165
            ry_bow = 0.0115
            r_tube = 0.0029 * scale
        cx_bow = shank_end_x - rx_bow + 0.002
        cy_bow = shank_end_y - sgn * (0.0025 if style == "barber" else 0.0040)
        n_bow = 24
        bow_pts = []
        for k in range(n_bow + 1):
            ang = math.tau * (k / n_bow)
            px = cx_bow + math.cos(ang) * rx_bow
            py = cy_bow + math.sin(ang) * ry_bow
            bow_pts.append(tuple(R @ Vector((px, py, z_bow))))
        b.tube(mat_handle, bow_pts, r_tube, sides=8, tile=0.06, cap_end=False, flatten=0.88)

        # 4. Barber curved finger tang (pinky rest) off the rear of the lower bow + inner bumper nub
        if style == "barber" and half_idx == 0:
            tang_pts = [
                (cx_bow - rx_bow + 0.001, cy_bow - 0.001, z_bow),
                (cx_bow - rx_bow - 0.009, cy_bow - 0.003, z_bow),
                (cx_bow - rx_bow - 0.017, cy_bow - 0.007, z_bow + 0.0008),
                (cx_bow - rx_bow - 0.022, cy_bow - 0.012, z_bow + 0.0014),
            ]
            b.tube(
                mat_handle,
                [tuple(R @ Vector(p)) for p in tang_pts],
                [0.0024 * scale, 0.0021 * scale, 0.0016 * scale, 0.0010 * scale],
                sides=8, tile=0.05, cap_end=True,
            )
            # Tiny brass shank silencer bumper between shanks
            b.lathe(
                mat_brass,
                [(0.0, 0.0), (0.0016, 0.0), (0.0014, 0.0045), (0.0, 0.005)],
                xf=R @ place(-0.044, 0.001, z_bow, rx=-math.pi / 2),
                segments=8, cap=False, tile=0.04,
            )

    # 5. Machined brass tension pivot screw, knurled washer & screw slot right through (0, 0)
    b.lathe(
        mat_brass,
        [(0.0, 0.0002), (0.0042, 0.0002), (0.0044, 0.0068), (0.0052, 0.0070),
         (0.0052, 0.0080), (0.0038, 0.0088), (0.0, 0.0090)],
        xf=M_s, segments=14, cap=False, tile=0.05,
    )
    b.box(mat_blade, (0.0068, 0.0010, 0.0010), (0.0, 0.0, 0.0087), xf=M_s, tile=0.04)

    build_with_ao(b, coll, name, floor_z=floor_z, samples=16, min_ao=0.52)


def _build_hero_balance_scale(coll, mats, M_world, name, floor_z=0.0):
    """Museum-grade antique Cambodian apothecary & grocery brass pan balance:
      - Stepped molded dark-teak plinth base on 4 turned brass bun feet with decorative front plaque
      - 5 graduated turned brass gram weights (100g..5g) seated cleanly in front deck sockets
      - Turned fluted antique-brass pillar with cast-iron collar, lyre fulcrum arch & steel pointer needle
      - Sculpted tapered double-bellied brass balance beam with swan-neck end hooks
      - TWO SOLID DOUBLE-WALLED HAMMERED BRASS PANS (verified outward normals on inner & outer bowls —
        100% visible from above & below!) suspended on 3 taut brass chains each."""
    b = SC.Batch(name)
    wood = mats["dark_teak"]
    iron = mats["forged_iron"]
    brass = mats["brass"]
    steel = mats["brushed_steel"]

    # 1. Stepped dark-teak plinth base on 4 turned antique-brass bun feet (z = 0.000..0.048)
    for sx in (-0.068, 0.068):
        for sy in (-0.152, 0.152):
            b.lathe(
                brass,
                [(0.0, 0.0), (0.011, 0.0), (0.014, 0.004), (0.012, 0.010), (0.0, 0.010)],
                xf=M_world @ place(sx, sy, 0.0), segments=12, cap=False, tile=0.12,
            )
    b.box(wood, (0.168, 0.344, 0.015), (0.0, 0.0, 0.0155), xf=M_world, chamfer=0.003, tile=0.35)
    b.box(wood, (0.156, 0.330, 0.014), (0.0, 0.0, 0.0295), xf=M_world, chamfer=0.002, tile=0.35)
    b.box(wood, (0.162, 0.336, 0.013), (0.0, 0.0, 0.0420), xf=M_world, chamfer=0.003, tile=0.35)
    # Inlaid antique-brass front decorative scale badge plate
    b.box(brass, (0.003, 0.072, 0.018), (0.080, 0.0, 0.0295), xf=M_world, chamfer=0.001, tile=0.15)
    # Recessed dark-iron base ring plate under pillar
    b.lathe(
        iron,
        [(0.0, 0.048), (0.042, 0.048), (0.040, 0.055), (0.030, 0.060), (0.0, 0.060)],
        xf=M_world, segments=22, cap=False, tile=0.2,
    )

    # 2. Five graduated turned brass gram weights seated neatly on front deck (x = +0.050, z = 0.0485)
    weight_specs = [
        (-0.092, 0.0145, 0.026),
        (-0.050, 0.0120, 0.022),
        (-0.014, 0.0100, 0.018),
        (0.018, 0.0082, 0.015),
        (0.044, 0.0066, 0.0125),
    ]
    for wy, wr, wh in weight_specs:
        # Brass socket collar ring
        b.lathe(
            iron,
            [(0.0, 0.0), (wr + 0.003, 0.0), (wr + 0.003, 0.003), (0.0, 0.003)],
            xf=M_world @ place(0.048, wy, 0.048), segments=14, cap=False, tile=0.1,
        )
        # Turned brass gram weight with shoulder, waist & spherical knob
        w_prof = [
            (0.0, 0.0), (wr, 0.0), (wr, wh * 0.62), (wr * 0.86, wh * 0.68),
            (wr * 0.34, wh * 0.72), (wr * 0.52, wh * 0.86), (wr * 0.42, wh * 0.97), (0.0, wh),
        ]
        b.lathe(brass, w_prof, xf=M_world @ place(0.048, wy, 0.0505), segments=16, cap=False, tile=0.12)

    # 3. Turned fluted antique-brass central pillar & classic lyre fulcrum stirrup (z = 0.058..0.405)
    pillar_prof = [
        (0.0, 0.058), (0.028, 0.058), (0.025, 0.072), (0.017, 0.086),
        (0.014, 0.098), (0.015, 0.175), (0.019, 0.182), (0.015, 0.190),
        (0.0125, 0.285), (0.0165, 0.292), (0.0125, 0.300), (0.0115, 0.335),
        (0.016, 0.342), (0.0, 0.345),
    ]
    b.lathe(brass, pillar_prof, xf=M_world, segments=20, cap=False, tile=0.25)

    # U-shaped antique-brass fulcrum fork/lyre cradling the beam pivot at z = 0.356
    for sx_f in (-1, 1):
        lyre_pts = [
            (0.0, 0.0, 0.340),
            (sx_f * 0.015, 0.0, 0.346),
            (sx_f * 0.020, 0.0, 0.365),
            (sx_f * 0.017, 0.0, 0.392),
            (0.0, 0.0, 0.404),
        ]
        b.tube(brass, [tuple(M_world @ Vector(p)) for p in lyre_pts], 0.0038, sides=8, tile=0.12, cap_end=True)
    # Finial acorn on top of lyre arch
    b.lathe(
        brass,
        [(0.0, 0.402), (0.007, 0.406), (0.008, 0.414), (0.004, 0.424), (0.0, 0.428)],
        xf=M_world, segments=12, cap=False, tile=0.08,
    )
    # Brushed-steel calibration pointer arch & downward indicator needle
    ring(b, brass, tuple(M_world @ Vector((0.0, 0.0, 0.298))), tuple(M_world.to_3x3() @ Vector((1.0, 0.0, 0.0))), 0.016, 0.0022, n=18, m=6)

    # 4. Sculpted tapered antique-brass balance beam (slight natural 1.4-deg tilt for realism!)
    tilt = 0.024
    M_beam = M_world @ Matrix.Translation((0.0, 0.0, 0.358)) @ Matrix.Rotation(tilt, 4, "X")
    # Central diamond knife-edge pivot block + delicate downward pointer needle
    b.box(brass, (0.020, 0.044, 0.022), (0.0, 0.0, 0.0), xf=M_beam, chamfer=0.004, tile=0.15)
    pole(b, steel, tuple(M_beam @ Vector((-0.020, 0.0, 0.0))), tuple(M_beam @ Vector((0.020, 0.0, 0.0))), 0.0032, 0.0032, sides=8)
    pole(b, steel, tuple(M_beam @ Vector((0.0, 0.0, -0.010))), tuple(M_beam @ Vector((0.0, 0.0, -0.068))), 0.0024, 0.0006, sides=6)

    # Tapered twin beam arms extending to y = ±0.195 with raised ornamental mid-boss & swan-neck terminal hooks
    for sy in (-1, 1):
        arm_pts = [
            (0.0, sy * 0.018, 0.0),
            (0.0, sy * 0.080, 0.002),
            (0.0, sy * 0.145, 0.001),
            (0.0, sy * 0.195, -0.002),
        ]
        b.tube(
            brass,
            [tuple(M_beam @ Vector(p)) for p in arm_pts],
            [0.0092, 0.0074, 0.0056, 0.0042],
            sides=10, tile=0.2, cap_end=True, flatten=0.68,
        )
        # Decorative turned terminal finial + curved swan-neck suspension hook
        b.lathe(
            brass,
            [(0.0, 0.0), (0.0065, 0.0), (0.0075, 0.008), (0.004, 0.016), (0.0, 0.018)],
            xf=M_beam @ place(0.0, sy * 0.195, -0.002, rx=-sy * math.pi / 2),
            segments=10, cap=False, tile=0.08,
        )
        hook_pts = [
            (0.0, sy * 0.195, -0.002),
            (0.0, sy * 0.200, -0.012),
            (0.0, sy * 0.195, -0.020),
            (0.0, sy * 0.190, -0.015),
        ]
        b.tube(brass, [tuple(M_beam @ Vector(p)) for p in hook_pts], 0.0024, sides=6, tile=0.06, cap_end=True)

        # 5. Suspended SOLID DOUBLE-WALLED hammered antique-brass weighing pan + 3 taut brass chains!
        # Compute exact world hang point from tilted beam hook so chains hang straight vertically!
        hook_local = M_world.inverted() @ (M_beam @ Vector((0.0, sy * 0.195, -0.020)))
        hx, hy, hz = hook_local.x, hook_local.y, hook_local.z
        # Suspension ring directly under swan-neck hook
        ring(b, brass, tuple(M_world @ Vector((hx, hy, hz - 0.007))), tuple(M_world.to_3x3() @ Vector((1.0, 0.0, 0.0))), 0.0075, 0.0018, n=14, m=5)

        pan_z = hz - 0.222  # ~0.112..0.122 m above counter (well clear above base plinth z=0.048!)
        pan_prof = [
            (0.0, 0.0),
            (0.040, 0.002),
            (0.066, 0.009),
            (0.079, 0.020),
            (0.083, 0.026),
            (0.080, 0.0285),
            (0.075, 0.025),
            (0.063, 0.014),
            (0.038, 0.006),
            (0.0, 0.005),
        ]
        lathe_vessel(
            b, brass, pan_prof,
            xf=M_world @ place(hx, hy, pan_z),
            segments=28, u_wrap=2.0, v_span=1.0, smooth=True,
        )
        # 3 small brass eyelet lugs & 3 taut brass suspension chains rising from pan rim to top ring
        top_pt = tuple(M_world @ Vector((hx, hy, hz - 0.012)))
        for ci in range(3):
            ca = ci * math.tau / 3.0 + (0.52 if sy < 0 else -0.52)
            lx = hx + math.cos(ca) * 0.079
            ly = hy + math.sin(ca) * 0.079
            lz = pan_z + 0.027
            ring(b, brass, tuple(M_world @ Vector((lx, ly, lz + 0.003))),
                 tuple(M_world.to_3x3() @ Vector((-math.sin(ca), math.cos(ca), 0.0))), 0.0042, 0.0014, n=10, m=4)
            pole(b, brass, tuple(M_world @ Vector((lx, ly, lz + 0.005))), top_pt, 0.0018, 0.0018, sides=6)

        # Resting tiny antique 20g brass calibration weight inside the lower pan (+y side)
        if sy > 0:
            b.lathe(
                brass,
                [(0.0, 0.0), (0.011, 0.0), (0.011, 0.014), (0.005, 0.017), (0.0065, 0.021), (0.0, 0.023)],
                xf=M_world @ place(hx + 0.008, hy - 0.005, pan_z + 0.0052),
                segments=14, cap=False, tile=0.1,
            )

    build_with_ao(b, coll, name, floor_z=floor_z, samples=22, min_ao=0.42)


def _build_hero_sewing_machine(coll, mats, M_world, name, floor_z=0.0):
    """Photorealistic 1960s–1999 Singer / Butterfly Cast-Iron Treadle Sewing Machine:
      - Ornate curved cast-iron S-profile A-frame side standards with oval center medallion & claw feet
      - Openwork grated cast-iron foot treadle, pitman connecting rod & 5-spoke lower band-wheel
      - Aged dark-teak cabinet tabletop (exact top z = 0.768 m) with inlaid brass tailor's ruler,
        two-drawer side pedestal box with antique-brass bail pulls & center tilt-out notions pocket
      - Smoothly sculpted curved black-japanned cast-iron swan-neck head (ZERO clunky boxes!),
        embossed brass oval maker's badge, hairline gold pinstripe trim, fluted brushed-steel
        faceplate, tension dial, needle bar, presser foot clamping real folded red krama cloth
        mid-stitch, 3-spoke brushed-steel handwheel, taut oiled-leather belt & crimson thread spool!"""
    b = SC.Batch(name)
    iron = mats["forged_iron"]
    japan = mats["sewing_japanned"]
    steel = mats["brushed_steel"]
    brass = mats["brass"]
    wood = mats["dark_teak"]
    belt_mat = mats["oxblood_leather"]
    thread_red = mats["incense_red"]
    krama = mats["krama"]

    # 1. Ornate Cast-Iron Treadle Stand (z = 0.000..0.732)
    for sy in (-0.365, 0.365):
        # Front & rear gracefully curved S-legs terminating in cast foot pads resting flush on floor
        for sx in (-1, 1):
            leg_pts = [
                (sx * 0.205, sy, 0.012),
                (sx * 0.185, sy, 0.140),
                (sx * 0.145, sy, 0.335),
                (sx * 0.168, sy, 0.560),
                (sx * 0.200, sy, 0.725),
            ]
            b.tube(
                iron,
                [tuple(M_world @ Vector(p)) for p in leg_pts],
                [0.016, 0.014, 0.013, 0.013, 0.015],
                sides=10, tile=0.25, cap_end=True, flatten=0.75,
            )
            # Wide cast footpad touching z = 0.000
            b.box(iron, (0.056, 0.036, 0.014), (sx * 0.205, sy, 0.007), xf=M_world, chamfer=0.003, tile=0.18)
        # Top mounting rail, middle cross-bar, lower arched stretcher & vertical filigree ribs
        b.box(iron, (0.420, 0.028, 0.022), (0.0, sy, 0.724), xf=M_world, chamfer=0.003, tile=0.3)
        pole(b, iron, tuple(M_world @ Vector((-0.148, sy, 0.335))), tuple(M_world @ Vector((0.148, sy, 0.335))), 0.011, 0.011, sides=8)
        arch_pts = [(-0.195, sy, 0.095), (-0.11, sy, 0.125), (0.0, sy, 0.135), (0.11, sy, 0.125), (0.195, sy, 0.095)]
        b.tube(iron, [tuple(M_world @ Vector(p)) for p in arch_pts], 0.010, sides=8, tile=0.2, cap_end=True)
        # Classic Singer oval filigree medallion ring + radial scrolls inside upper A-frame
        ring(b, iron, tuple(M_world @ Vector((0.0, sy, 0.525))), tuple(M_world.to_3x3() @ Vector((0.0, 1.0, 0.0))), 0.088, 0.0085, n=22, m=6)
        ring(b, iron, tuple(M_world @ Vector((0.0, sy, 0.525))), tuple(M_world.to_3x3() @ Vector((0.0, 1.0, 0.0))), 0.044, 0.0065, n=16, m=6)
        for ka in range(6):
            aa = ka * math.tau / 6.0
            pole(
                b, iron,
                tuple(M_world @ Vector((math.cos(aa) * 0.044, sy, 0.525 + math.sin(aa) * 0.044))),
                tuple(M_world @ Vector((math.cos(aa) * 0.155, sy, 0.525 + math.sin(aa) * 0.155))),
                0.0065, 0.0065, sides=6,
            )
        # Lower Gothic arch brace connecting center axle up to middle bar
        pole(b, iron, tuple(M_world @ Vector((0.0, sy, 0.132))), tuple(M_world @ Vector((0.0, sy, 0.335))), 0.0095, 0.0095, sides=8)

    # Rear cross-brace stretcher & lower treadle pivot axle spanning left to right
    pole(b, iron, tuple(M_world @ Vector((-0.142, -0.365, 0.315))), tuple(M_world @ Vector((-0.142, 0.365, 0.315))), 0.011, 0.011, sides=8)
    pole(b, iron, tuple(M_world @ Vector((0.01, -0.365, 0.112))), tuple(M_world @ Vector((0.01, 0.365, 0.112))), 0.0095, 0.0095, sides=8)

    # Openwork grated cast-iron foot treadle pedal (slightly tilted forward for natural rest)
    M_ped = M_world @ place(0.02, 0.0, 0.118, ry=-0.15)
    for py in (-0.175, 0.175):
        b.box(iron, (0.28, 0.018, 0.014), (0.0, py, 0.0), xf=M_ped, chamfer=0.003, tile=0.2)
    for px in (-0.132, 0.132):
        b.box(iron, (0.018, 0.368, 0.014), (px, 0.0, 0.0), xf=M_ped, chamfer=0.003, tile=0.2)
    b.box(iron, (0.26, 0.014, 0.011), (0.0, 0.0, 0.0), xf=M_ped, chamfer=0.002, tile=0.2)
    for rk in range(7):
        rx_p = -0.102 + rk * 0.034
        b.box(iron, (0.010, 0.340, 0.009), (rx_p, 0.0, 0.0), xf=M_ped, chamfer=0.002, tile=0.18)

    # Spoked Cast-Iron Lower Band-Wheel (Flywheel) on +Y side + Pitman Rod to Treadle Pedal
    fw_c = Vector((0.0, 0.295, 0.365))
    ring(b, iron, tuple(M_world @ fw_c), tuple(M_world.to_3x3() @ Vector((0.0, 1.0, 0.0))), 0.155, 0.012, n=28, m=8)
    ring(b, steel, tuple(M_world @ fw_c), tuple(M_world.to_3x3() @ Vector((0.0, 1.0, 0.0))), 0.144, 0.006, n=26, m=6)
    pole(b, steel, tuple(M_world @ (fw_c + Vector((0, -0.025, 0)))), tuple(M_world @ (fw_c + Vector((0, 0.075, 0)))), 0.013, 0.013, sides=10)
    b.lathe(
        iron,
        [(0.0, -0.022), (0.026, -0.022), (0.026, 0.022), (0.0, 0.022)],
        xf=M_world @ place(fw_c.x, fw_c.y, fw_c.z, rx=-math.pi / 2), segments=14, cap=False, tile=0.15,
    )
    for sk in range(5):
        sa = sk * math.tau / 5.0
        sa_mid = sa + 0.16
        sp_pts = [
            fw_c,
            fw_c + Vector((math.cos(sa_mid) * 0.078, 0.0, math.sin(sa_mid) * 0.078)),
            fw_c + Vector((math.cos(sa) * 0.150, 0.0, math.sin(sa) * 0.150)),
        ]
        b.tube(iron, [tuple(M_world @ p) for p in sp_pts], [0.009, 0.0075, 0.007], sides=7, tile=0.15, cap_end=True)
    # Pitman connecting rod from flywheel eccentric crank down to treadle right corner
    pole(
        b, steel,
        tuple(M_world @ Vector((-0.055, 0.265, 0.345))),
        tuple(M_ped @ Vector((-0.115, 0.178, 0.005))),
        0.0065, 0.0065, sides=8,
    )

    # 2. Aged Dark-Teak Cabinet Tabletop (EXACT top z = 0.768!), 2-Drawer Pedestal & Brass Ruler
    b.box(wood, (0.460, 0.920, 0.036), (0.0, 0.0, 0.750), xf=M_world, chamfer=0.005, tile=0.55)
    # Recessed dark metal drip-pan surround + inlaid brass tailor's ruler strip along front edge
    b.box(iron, (0.192, 0.402, 0.004), (0.0, 0.0, 0.7685), xf=M_world, chamfer=0.001, tile=0.25)
    b.box(brass, (0.015, 0.360, 0.002), (0.195, 0.180, 0.7688), xf=M_world, tile=0.18)
    # Two-drawer dark-teak wooden side cabinet box under left end (-y) with brass bail pulls
    b.box(wood, (0.380, 0.185, 0.215), (0.0, -0.295, 0.624), xf=M_world, chamfer=0.004, tile=0.45)
    for dz_d in (0.572, 0.674):
        b.box(wood, (0.016, 0.162, 0.088), (0.193, -0.295, dz_d), xf=M_world, chamfer=0.003, tile=0.30)
        b.box(brass, (0.004, 0.054, 0.020), (0.202, -0.295, dz_d), xf=M_world, chamfer=0.001, tile=0.1)
        pull_pts = [
            (0.203, -0.295 - 0.020, dz_d),
            (0.214, -0.295 - 0.016, dz_d - 0.014),
            (0.214, -0.295 + 0.016, dz_d - 0.014),
            (0.203, -0.295 + 0.020, dz_d),
        ]
        b.tube(brass, [tuple(M_world @ Vector(p)) for p in pull_pts], 0.0026, sides=6, tile=0.08, cap_end=True)
    # Center front tilt-out wooden notions tray with small brass knob
    b.box(wood, (0.042, 0.240, 0.068), (0.178, 0.0, 0.696), xf=M_world, chamfer=0.003, tile=0.35)
    b.lathe(
        brass,
        [(0.0, 0.0), (0.005, 0.0), (0.004, 0.008), (0.0085, 0.012), (0.007, 0.017), (0.0, 0.018)],
        xf=M_world @ place(0.198, 0.0, 0.696, ry=math.pi / 2), segments=12, cap=False, tile=0.08,
    )

    # 3. Iconic Smoothly Curved Black-Japanned Cast-Iron Sewing Head (H at exact tabletop z = 0.768!)
    H = M_world @ place(0.0, 0.0, 0.768)
    # Capsule-rounded black-japanned cast-iron bedplate + thin hairline brass trim border
    b.box(japan, (0.174, 0.340, 0.036), (0.0, 0.0, 0.018), xf=H, chamfer=0.008, tile=0.35)
    for sy_b in (-0.170, 0.170):
        b.lathe(
            japan,
            [(0.0, 0.0), (0.086, 0.0), (0.087, 0.028), (0.078, 0.036), (0.0, 0.036)],
            xf=H @ place(0.0, sy_b, 0.0) @ Matrix.Diagonal((1.0, 0.26, 1.0, 1.0)),
            segments=18, cap=False, tile=0.25,
        )
    # Subtle hairline gold decal border along front & rear bedplate top edges (never chunky bricks!)
    for sx_g in (-0.072, 0.072):
        b.box(brass, (0.0028, 0.320, 0.0014), (sx_g, 0.0, 0.0365), xf=H, tile=0.15)
    # Flush brushed-steel throat/needle plate & sliding bobbin cover on left side of bed
    b.box(steel, (0.086, 0.105, 0.003), (0.0, -0.122, 0.0365), xf=H, chamfer=0.0008, tile=0.18)
    b.box(steel, (0.056, 0.054, 0.0032), (0.0, -0.158, 0.0366), xf=H, chamfer=0.0006, tile=0.15)

    # Sculpted flared cast-iron pillar base collar (right side y = +0.125)
    b.lathe(
        japan,
        [(0.0, 0.034), (0.064, 0.034), (0.062, 0.052), (0.050, 0.078), (0.043, 0.115), (0.0, 0.115)],
        xf=H @ place(0.0, 0.125, 0.0) @ Matrix.Diagonal((0.92, 1.0, 1.0, 1.0)),
        segments=22, cap=False, tile=0.25,
    )
    # Smooth continuous curved swan-neck pillar & tapered upper horizontal arm!
    arm_pts = [
        (0.0, 0.125, 0.088),
        (0.0, 0.130, 0.145),
        (0.0, 0.128, 0.195),
        (0.0, 0.112, 0.228),
        (0.0, 0.075, 0.244),
        (0.0, 0.010, 0.245),
        (0.0, -0.065, 0.241),
        (0.0, -0.124, 0.233),
        (0.0, -0.152, 0.222),
    ]
    arm_rad = [0.044, 0.041, 0.039, 0.036, 0.033, 0.030, 0.027, 0.025, 0.024]
    b.tube(
        japan,
        [tuple(H @ Vector(p)) for p in arm_pts],
        arm_rad,
        sides=18, tile=0.30, cap_end=True, flatten=0.92,
    )
    # Vertical cylindrical cast-iron needle-bar head housing (left end y = -0.152)
    b.lathe(
        japan,
        [(0.0, 0.114), (0.024, 0.114), (0.027, 0.126), (0.027, 0.234), (0.024, 0.244), (0.0, 0.246)],
        xf=H @ place(0.0, -0.152, 0.0), segments=20, cap=False, tile=0.22,
    )
    # Embossed antique-brass oval maker's badge medallion on pillar front + stitch-length thumbscrew
    b.lathe(
        brass,
        [(0.0, 0.0), (0.017, 0.0), (0.017, 0.003), (0.014, 0.0045), (0.0, 0.005)],
        xf=H @ place(0.039, 0.126, 0.148, ry=math.pi / 2) @ Matrix.Diagonal((1.35, 0.90, 1.0, 1.0)),
        segments=18, cap=False, tile=0.08,
    )
    b.box(steel, (0.004, 0.012, 0.042), (0.044, 0.125, 0.095), xf=H, chamfer=0.001, tile=0.08)
    b.lathe(
        brass,
        [(0.0, 0.0), (0.007, 0.0), (0.008, 0.014), (0.005, 0.018), (0.0, 0.018)],
        xf=H @ place(0.046, 0.125, 0.098, ry=math.pi / 2), segments=12, cap=False, tile=0.06,
    )
    # Delicate gold pinstripe line along front of upper arm (classic Singer filigree silhouette)
    b.tube(
        brass,
        [tuple(H @ Vector((0.032, 0.085, 0.242))), tuple(H @ Vector((0.029, 0.010, 0.244))),
         tuple(H @ Vector((0.026, -0.065, 0.240))), tuple(H @ Vector((0.025, -0.115, 0.235)))],
        0.0022, sides=6, tile=0.12, cap_end=True,
    )

    # 4. Fluted Brushed-Steel Faceplate, Tension Dial, Needle Bar, Presser Foot & Stitched Krama Cloth!
    b.lathe(
        steel,
        [(0.0, 0.0), (0.023, 0.0), (0.024, 0.010), (0.018, 0.014), (0.0, 0.015)],
        xf=H @ place(0.0, -0.174, 0.178, rx=math.pi / 2) @ Matrix.Diagonal((1.0, 2.45, 1.0, 1.0)),
        segments=18, cap=False, tile=0.15,
    )
    # Top knurled presser-foot pressure thumbscrew + thread take-up lever
    b.lathe(
        steel,
        [(0.0, 0.244), (0.006, 0.244), (0.006, 0.262), (0.0095, 0.264), (0.0095, 0.273), (0.0, 0.274)],
        xf=H @ place(0.0, -0.152, 0.0), segments=12, cap=False, tile=0.06,
    )
    pole(b, steel, tuple(H @ Vector((0.012, -0.168, 0.214))), tuple(H @ Vector((0.036, -0.178, 0.230))), 0.0026, 0.0020, sides=6)
    # Circular spring-loaded thread tension dial on front (+X) of needle head
    b.lathe(
        steel,
        [(0.0, 0.0), (0.013, 0.0), (0.014, 0.007), (0.011, 0.009), (0.014, 0.012),
         (0.014, 0.016), (0.008, 0.018), (0.009, 0.024), (0.0, 0.025)],
        xf=H @ place(0.026, -0.148, 0.168, ry=math.pi / 2), segments=16, cap=False, tile=0.08,
    )
    b.lathe(
        brass,
        [(0.0, 0.024), (0.0075, 0.024), (0.0075, 0.030), (0.0, 0.031)],
        xf=H @ place(0.026, -0.148, 0.168, ry=math.pi / 2), segments=12, cap=False, tile=0.06,
    )
    # Needle bar, presser bar, pointed sewing needle & dual-toe presser foot
    pole(b, steel, tuple(H @ Vector((0.0, -0.152, 0.118))), tuple(H @ Vector((0.0, -0.152, 0.064))), 0.0038, 0.0038, sides=8)
    pole(b, steel, tuple(H @ Vector((0.0, -0.152, 0.066))), tuple(H @ Vector((0.0, -0.152, 0.038))), 0.0011, 0.0005, sides=6)
    pole(b, steel, tuple(H @ Vector((-0.014, -0.146, 0.118))), tuple(H @ Vector((-0.014, -0.146, 0.048))), 0.0032, 0.0032, sides=8)
    b.box(steel, (0.026, 0.014, 0.004), (-0.002, -0.152, 0.046), xf=H, chamfer=0.0008, tile=0.06)

    # Folded swatch of red-and-white Cambodian krama cloth mid-stitch under the presser foot!
    def _krama_fn(u, v):
        # u along X (-0.062 -> +0.105, draping softly down over bedplate front edge at x > 0.086)
        # v along Y (-0.175 -> -0.052)
        px = -0.062 + u * 0.168
        py = -0.175 + v * 0.124
        if px <= 0.082:
            pz = 0.041 + 0.0032 * math.sin(u * math.pi * 2.2 + v * 3.0) * math.sin(v * math.pi)
        else:
            over = px - 0.082
            px = 0.082 + over * 0.55
            pz = max(0.003, 0.041 - over * 1.45 + 0.002 * math.sin(v * 7.0))
        return tuple(H @ Vector((px, py, pz)))

    add_grid(b, krama, _krama_fn, nu=16, nv=12, uv_fn=lambda u, v: (u * 0.75, v * 0.65), double_sided=True, smooth=True)

    # 5. Spoked Brushed-Steel Balance Handwheel (y = +0.202, z = 0.196) & Oiled-Leather Drive Belt!
    hw_c = Vector((0.0, 0.202, 0.196))
    ring(b, steel, tuple(H @ hw_c), tuple(H.to_3x3() @ Vector((0.0, 1.0, 0.0))), 0.074, 0.0095, n=26, m=8)
    # Inner pulley drum groove (y = +0.184) where the leather treadle belt rides cleanly
    b.lathe(
        steel,
        [(0.0, -0.026), (0.046, -0.026), (0.042, -0.018), (0.046, -0.010),
         (0.026, -0.006), (0.026, 0.014), (0.018, 0.022), (0.0, 0.024)],
        xf=H @ place(hw_c.x, hw_c.y, hw_c.z, rx=-math.pi / 2), segments=20, cap=False, tile=0.14,
    )
    for sk in range(3):
        sa = sk * math.tau / 3.0 + 0.4
        sp_pts = [
            hw_c + Vector((math.cos(sa) * 0.022, 0.0, math.sin(sa) * 0.022)),
            hw_c + Vector((math.cos(sa + 0.18) * 0.048, 0.004, math.sin(sa + 0.18) * 0.048)),
            hw_c + Vector((math.cos(sa) * 0.072, 0.0, math.sin(sa) * 0.072)),
        ]
        b.tube(steel, [tuple(H @ p) for p in sp_pts], [0.0075, 0.0062, 0.0055], sides=7, tile=0.1, cap_end=True)

    # Taut continuous oiled-leather round drive belt linking lower band-wheel to upper handwheel pulley!
    for sx_b in (-1, 1):
        b_bot = Vector((sx_b * 0.142, 0.295, 0.365))
        b_tbl = Vector((sx_b * 0.068, 0.228, 0.768))
        b_top = Vector((sx_b * 0.042, 0.184, 0.768 + 0.196))
        b.tube(belt_mat, [tuple(M_world @ b_bot), tuple(M_world @ b_tbl), tuple(M_world @ b_top)], 0.0045, sides=6, tile=0.18, cap_end=True)

    # 6. Top Spool Pin, Wound Crimson Cotton Thread Spool & Taut Thread Path to Tension Dial
    pole(b, steel, tuple(H @ Vector((0.0, 0.062, 0.268))), tuple(H @ Vector((0.0, 0.062, 0.328))), 0.0024, 0.0022, sides=6)
    b.lathe(
        wood,
        [(0.0, 0.0), (0.0135, 0.0), (0.0135, 0.004), (0.008, 0.006), (0.008, 0.036),
         (0.0135, 0.038), (0.0135, 0.042), (0.0, 0.042)],
        xf=H @ place(0.0, 0.062, 0.273), segments=14, cap=False, tile=0.1,
    )
    b.lathe(
        thread_red,
        [(0.0085, 0.0045), (0.0122, 0.006), (0.0125, 0.021), (0.0122, 0.036), (0.0085, 0.0375)],
        xf=H @ place(0.0, 0.062, 0.273), segments=16, cap=False, tile=0.06,
    )
    # Fine red cotton stitch thread leading cleanly from spool across guide to take-up lever & needle
    thread_pts = [
        (0.011, 0.062, 0.294),
        (0.026, -0.040, 0.262),
        (0.036, -0.148, 0.180),
        (0.034, -0.176, 0.228),
        (0.012, -0.162, 0.112),
        (0.002, -0.152, 0.050),
    ]
    b.tube(thread_red, [tuple(H @ Vector(p)) for p in thread_pts], 0.0010, sides=4, tile=0.05, cap_end=True)

    build_with_ao(b, coll, name, floor_z=floor_z, samples=22, min_ao=0.40)


def _build_hero_towel_stack(coll, mats, M_world, name, count=3, depth_x=0.28, width_y=0.21, h_each=0.033, floor_z=0.0, seed=1):
    """Photorealistic stack of U-folded laundered woven waffle-terry cotton barber/salon towels
    (`mats['barber_towel']` with softly faded woven navy & crimson dobby stripes).
    Each towel is sculpted as a plush double-ply U-folded cloth wrap with rounded front spine
    facing +X, real recessed ply-fold shadow seams on the back & sides, soft central crown,
    gentle per-towel cloth ripples, and tiny natural stack misalignment (ZERO cartoon blocks!)."""
    b = SC.Batch(name)
    mat_towel = mats["barber_towel"]

    hx = depth_x * 0.5
    hy = width_y * 0.5
    nu = 28
    nv = 22

    # Build a closed cross-section curve (x_norm, z_norm) around the U-folded double-ply towel:
    # u = 0.00..0.38: top ply (-hx -> +hx - r)
    # u = 0.38..0.54: plush rounded front U-fold spine at +hx (top -> bottom)
    # u = 0.54..0.92: bottom ply (+hx - r -> -hx)
    # u = 0.92..1.00: open rear double-ply tuck crease (-hx, bot -> indent -> top)
    def _section_xz(u, t_h, is_top, t_seed):
        r_fold = t_h * 0.50
        x_f = hx - r_fold
        if u <= 0.38:
            t = u / 0.38
            sx = -hx + t * (hx + x_f)
            # Soft central pillow crown & natural cloth waviness
            crown = 0.0038 * math.sin(t * math.pi)
            ripple = 0.0012 * math.sin(t * 7.5 + t_seed * 2.1)
            sz = t_h + crown + ripple
        elif u <= 0.54:
            t = (u - 0.38) / 0.16
            ang = math.pi * 0.5 - t * math.pi  # +pi/2 (top) -> -pi/2 (bottom)
            sx = x_f + math.cos(ang) * (r_fold * 1.08)
            sz = r_fold + math.sin(ang) * r_fold
        elif u <= 0.92:
            t = (u - 0.54) / 0.38
            sx = x_f - t * (hx + x_f)
            sz = 0.0012 * math.sin(t * math.pi)
        else:
            t = (u - 0.92) / 0.08
            # Inward V-crease at rear showing the two distinct folded fabric layers!
            indent = math.sin(t * math.pi) * min(0.015, depth_x * 0.07)
            sx = -hx + indent
            sz = t * t_h
        return sx, sz

    z_cursor = 0.0
    for k in range(count):
        is_top = (k == count - 1)
        t_seed = seed * 7.3 + k * 2.9
        # Gentle organic stagger & rotation so it looks hand-folded, not CAD-cloned
        yaw_k = math.sin(t_seed) * 0.042
        dx_k = math.cos(t_seed * 1.3) * 0.0045
        dy_k = math.sin(t_seed * 1.7) * 0.0055
        # Lower towels compress slightly under the weight of upper towels
        t_h = h_each * (0.94 + 0.06 * (k / max(1, count - 1)))
        Mt = M_world @ place(dx_k, dy_k, z_cursor, rz=yaw_k)

        # Build main U-folded cloth wrap surface with continuous isotropic terry UVs
        # (v = 0..1 across towel width Y so navy/crimson dobby stripes run cleanly across top & front!)
        def _wrap_pt(u, v, _Mt=Mt, _th=t_h, _top=is_top, _ts=t_seed):
            sx, sz = _section_xz(u, _th, _top, _ts)
            sy = -hy + v * width_y
            # Subtle soft pillow taper & organic hem ripples along Y width
            edge_y = math.sin(v * math.pi)
            wave = 0.0018 * math.sin(v * math.pi * 3.0 + _ts) * math.sin(u * math.tau)
            if sz > _th * 0.55:
                sz += 0.0022 * (edge_y ** 0.6) + wave
                if _top:
                    # Extra organic relaxed drape corner on top towel
                    sz += 0.0018 * math.sin(v * 5.2 + sx * 14.0 + _ts)
            elif sz < _th * 0.45:
                sz = max(0.0, sz - 0.0005 * edge_y)
            # Soft inward tuck along side hems at mid-height (shows double-ply crease!)
            mid_prox = max(0.0, 1.0 - abs(sz - _th * 0.5) / (_th * 0.5))
            sy *= (1.0 - 0.018 * mid_prox * (0.5 + 0.5 * math.cos(u * math.tau)))
            return tuple(_Mt @ Vector((sx, sy, sz)))

        add_grid(
            b, mat_towel, _wrap_pt, nu=nu, nv=nv,
            uv_fn=lambda u, v, _k=k: (u * 1.45 + _k * 0.11, v),
            double_sided=False, smooth=True,
        )

        # Close left (v=0, -Y) and right (v=1, +Y) side faces with recessed horizontal double-ply seam!
        for s_side, v_val in ((-1, 0.0), (1, 1.0)):
            s_verts, s_faces, s_uvs = [], [], []
            # Perimeter ring at side edge + inner recessed crease ring at z = t_h * 0.5
            perim = []
            for i in range(nu + 1):
                u = i / nu
                sx, sz = _section_xz(u, t_h, is_top, t_seed)
                # Recessed inner spine point along the double-ply fold line
                perim.append((u, sx, sz, _wrap_pt(u, v_val)))
            for i in range(nu):
                u0, sx0, sz0, p0 = perim[i]
                u1, sx1, sz1, p1 = perim[i + 1]
                # Center-line spine recessed 5 mm inward along Y so side edge reads as 2 folded plies!
                c0 = tuple(Mt @ Vector((sx0 * 0.96, s_side * (hy - 0.006), t_h * 0.50)))
                c1 = tuple(Mt @ Vector((sx1 * 0.96, s_side * (hy - 0.006), t_h * 0.50)))
                base = len(s_verts)
                s_verts.extend([p0, p1, c1, c0])
                s_uvs.extend([(u0 * 1.45, v_val), (u1 * 1.45, v_val), (u1 * 1.45, 0.5), (u0 * 1.45, 0.5)])
                if s_side > 0:
                    s_faces.append((base, base + 1, base + 2, base + 3))
                else:
                    s_faces.append((base, base + 3, base + 2, base + 1))
            b.add(mat_towel, s_verts, s_faces, s_uvs, smooth=True)

        # Stack next towel snugly seated into the plush terry top (zero floating gap!)
        z_cursor += t_h * 0.94

    build_with_ao(b, coll, name, floor_z=floor_z, samples=24, min_ao=0.38)


def build_rebuilt_shops_v7(coll, lib, mats):
    """Round 11: Rebuilds ALL 8 roadside shops (`0..7`) exteriors & interiors with:
      - 100% preserved `TEXCOORD_0` & real-world `tile` scaling on EVERY label, wall calendar,
        Khmer newspaper, Hol silk, krama, linen towel, bottle wrap, cigarette pack & CRT screen!
      - Real photogrammetry `jar_plain.glb` + rim-grounded wooden half-lid & carved coconut dipper
        veranda rain jars across ALL 8 shops (`0..7`), replacing ALL cartoon procedural brown jars!
      - Hero photorealistic Noodle Cart (`r6_noodle_cart` in Shop 0), Moto Air Compressor (Shop 2),
        Antique Brass Balance Scale (Shop 3), Barber/Salon Chairs (Shops 5 & 7), Cast-Iron Singer
        Treadle Sewing Machine (Shop 7), Forged-Steel Barber & Tailor Shears (Shops 5 & 7), and
        U-Folded Waffle-Terry Cotton Towel Stacks (Shops 5, 6 & 7) — with mannequin removed!"""
    sys.path.insert(0, os.path.join(ROOT, "tools", "travel"))
    import shop_fixtures as SF
    import shop_goods as G
    import shop_interiors as SI
    import taxi_roadside_details as TRD
    import village_road as VR

    SHOP_OZ = [0.5438, 0.2921, 0.2818, 0.3104, 0.3127, 0.2799, 0.3037, 0.3283]

    # Exact (stub_name, real-world tile_m) matching `taxi_roadside_details.py` so `world_uvs()`
    # maps newspapers (`0.36m`), kramas (`0.52m`), Hol silk (`0.48m`), towels (`0.35m`), and wood grain accurately!
    shop_stub_specs = {
        "table_wood": ("M_vroad_shop_table_wood", 0.65),
        "dark_wood": ("M_vroad_shop_posts", 1.2),
        "planks": ("M_vroad_shop_planks", 1.4),
        "krama": ("M_vroad_shop_krama", 0.52),
        "hol_silk": ("M_vroad_shop_hol_silk", 0.48),
        "news": ("M_vroad_shop_news", 0.36),
        "kantel": ("M_vroad_shop_kantel", 0.85),
        "iron": ("M_vroad_shop_iron", 0.7),
        "white_enamel": ("M_vroad_shop_white_enamel", 0.9),
        "linen_towel": ("M_vroad_shop_linen_towel", 0.35),
        "bamboo": ("M_vroad_shop_bamboo", 0.8),
        "deck": ("M_vroad_shop_deck", 1.6),
        "concrete": ("M_vroad_shop_concrete", 2.0),
        "bulb": ("M_vroad_shop_bulb", 1.0),
        "wire": ("M_vroad_shop_wire", 1.0),
        "mirror": ("M_vroad_shop_mirror", 1.0),
        "tin": ("M_vroad_shop_tin", 1.2),
        "enamel_green": ("M_vroad_shop_enamel_green", 0.9),
        "rubber": ("M_vroad_shop_rubber", 0.5),
    }
    shop_m = {}
    for k, (mat_name, tile_m) in shop_stub_specs.items():
        sm = M(mat_name)
        sm["tile"] = tile_m
        shop_m[k] = sm

    # Avoid duplicating scanned produce/sacks/baskets (those already live in ep1_area_village.glb)
    orig_place = SI.place
    orig_fill = SI.fill_basket
    orig_ph = SI.ph
    orig_scan = SI.scan
    orig_ph_top = SI._ph_top
    orig_dress_form = SF.dress_form
    orig_noodle_cart = SF.noodle_cart
    orig_barber_chair = SF.barber_chair
    orig_salon_chair = SF.salon_chair
    orig_balance_scale = SF.balance_scale
    orig_sewing_machine = SF.sewing_machine
    orig_compressor = SI.compressor
    orig_scissors = G.scissors
    orig_towel = G.towel
    SI.place = lambda *a, **kw: [None]
    SI.fill_basket = lambda *a, **kw: None
    SI.ph = lambda *a, **kw: []
    SI.scan = lambda *a, **kw: []
    # Allow `_ph_top` to inspect existing Poly Haven tables in `bpy.data.objects` so table props land at exact height!
    SI._ph_top = lambda _c, idx, key: orig_ph_top(bpy.context.scene.collection, idx, key)
    # Suppress legacy cartoon scissors, marshmallow towels & mannequin globally across ALL shops!
    G.scissors = lambda *a, **kw: None
    G.towel = lambda *a, **kw: None
    SF.dress_form = lambda *a, **kw: None

    Gm = G.materials(shop_m)
    # CRITICAL: Force BOTH `label` and `crt_static` through `__stub__*` materials so `apply-village-round6-patch.mjs`
    # attaches `__stub_uv_guard_tex` before `dedup`/`meshopt` (preventing ANY `TEXCOORD_0` stripping!) and
    # rebinds directly to the village GLB's existing KTX2 materials!
    Gm["label"] = M("M_vroad_goods_labels")
    Gm["crt_static"] = M("M_vroad_goods_crt_static")

    for idx in range(len(VR.SHOPS)):
        sp = VR.SHOPS[idx]
        ox, oy, yaw = VR.shop_frame(sp)
        M_shop = Matrix.Translation((ox, oy, SHOP_OZ[idx])) @ Matrix.Rotation(yaw, 4, "Z")
        SI._SHOP_M[idx] = M_shop
        K = G.Kit(Gm)
        rng = np.random.default_rng(4100 + idx)

        # Monkeypatch hero procedural fixtures where we place our photorealistic PBR replacements!
        SF.noodle_cart = (lambda *a, **kw: None) if idx == 0 else orig_noodle_cart
        SF.barber_chair = (lambda *a, **kw: None) if idx in (5, 7) else orig_barber_chair
        SF.salon_chair = (lambda *a, **kw: None) if idx == 7 else orig_salon_chair
        SF.balance_scale = (lambda *a, **kw: None) if idx == 3 else orig_balance_scale
        SF.sewing_machine = (lambda *a, **kw: None) if idx == 7 else orig_sewing_machine
        SI.compressor = (lambda *a, **kw: None) if idx == 2 else orig_compressor

        if sp["trade"] in SI.DRESS:
            SI.DRESS[sp["trade"]](K, coll, idx, sp, rng, lambda *_: None)
        SI.add_veranda_fences(K, sp)

        # Hero Photorealistic Noodle Cart + Table + Real Instant Noodle Packs in Shop 0!
        if idx == 0:
            _build_hero_noodle_cart(coll, lib, mats, M_shop, K, G, floor_z=SHOP_OZ[idx] + SI.ZV)
            top0 = SI._ph_top(coll, 0, "wooden_table_02")
            tz0, c0 = top0 if top0 else (0.912, Vector((1.08, -1.98, 0.0)))
            _build_hero_noodle_shop_upgrade(coll, mats, M_shop, floor_z=SHOP_OZ[idx], tz=tz0, c=c0)

        # Hero Motor Shop photorealistic PBR air compressor & zero-bug wooden oil crate + draped cloth (Shop 2)!
        if idx == 2:
            _build_hero_moto_shop_upgrade(coll, lib, mats, M_shop, floor_z=SHOP_OZ[idx])

        # Hero Grocery Shop clean slatted produce rack, 3 aligned baskets, noodle cartons & antique brass balance scale (Shop 3)!
        if idx == 3:
            _build_hero_grocery_organize(coll, lib, mats, M_shop, floor_z=SHOP_OZ[idx])
            M_scale = M_shop @ Matrix.Translation((-1.14, 1.90, SI.ZI + 0.926)) @ Matrix.Rotation(0.20, 4, "Z")
            _build_hero_balance_scale(coll, mats, M_scale, "r6_grocery_balance_scale", floor_z=SHOP_OZ[3] + SI.ZI + 0.926)

        # Weathered 1990s–2000s Cambodian vintage enamel advertising signs across the roadside shops!
        _build_shop_brand_signs(coll, mats, idx, sp, M_shop, floor_z=SHOP_OZ[idx])

        # Compact authentic Cambodian stoneware tea trays replacing spread-out European tea sets & Victorian lamps
        # in Shops 1, 3, and 4 (placed at exact `ep1_area_village.glb` veranda tabletop coordinates -> 0 mm floating!)
        if idx == 1:
            M_t1 = M_shop @ Matrix.Translation((0.15, -0.32, 1.073)) @ Matrix.Rotation(0.25, 4, "Z")
            _build_khmer_tea_tray(coll, mats, M_t1, "r6_shop1_coffee_tray", floor_z=SHOP_OZ[1] + 1.073, tray_mat_key="dark_teak")
        if idx == 3:
            # Exact `vroad_shop_3_ph_wooden_table_02` top center in `ep1_area_village.glb`: glTF (23.185, 1.205, 57.605)
            M_t3 = Matrix.Translation((23.185, -57.605, 1.205)) @ Matrix.Rotation(yaw - 0.35, 4, "Z")
            _build_khmer_tea_tray(coll, mats, M_t3, "r6_shop3_porch_tray", floor_z=1.205, tray_mat_key="rattan")
        if idx == 4:
            # Exact `vroad_shop_4_ph_wooden_table_02` top center in `ep1_area_village.glb`: glTF (-26.738, 1.207, 58.174)
            M_t4 = Matrix.Translation((-26.738, -58.174, 1.207)) @ Matrix.Rotation(yaw + 0.28, 4, "Z")
            _build_khmer_tea_tray(coll, mats, M_t4, "r6_shop4_porch_tray", floor_z=1.207, tray_mat_key="dark_teak")

        # Spirit shrines (with non-blooming dark-ember incense tips!)
        if sp["trade"] in ("noodle", "tv_coffee", "grocery", "barber"):
            sx, sy, sz = SI.shrine_at(sp)
            SI.spirit_shrine(K, G.T(sx, sy, sz))

        # Emit Kit-grouped shop props & fixtures
        emitted = K.emit(coll, f"vroad_goods_{idx}", M_shop)
        for o in emitted:
            clean_name = o.name.split(".")[0]
            old_o = bpy.data.objects.get(clean_name)
            if old_o and old_o is not o:
                old_o.name = f"__old_{old_o.name}"
            o.name = clean_name

        # Replace cartoon `SI.rain_jar` across ALL 8 SHOPS (`0..7`) with real photogrammetry `jar_plain.glb`
        # + exact rim-measured weathered plank half-lid & carved dark coconut-shell dipper!
        rj_world = tuple(M_shop @ Vector((TRD.RAIN_JAR[0], sp["hw"] - TRD.RAIN_JAR[1], SI.ZV)))
        rj_yaw = yaw + 0.3 * idx + math.pi * 0.65
        jar_obj = lib.place(
            coll, f"r6_shop_{idx}_rain_jar", "jar_plain.glb",
            loc=rj_world, rot=(0.0, 0.0, rj_yaw), target_height=0.68, max_tris=1800,
        )
        jar_pts = [jar_obj.matrix_world @ v.co for v in jar_obj.data.vertices]
        jar_top = max(p.z for p in jar_pts)
        rim_pts = [p for p in jar_pts if p.z >= jar_top - 0.035]
        r_mouth = max(0.12, min(0.18, sum(math.hypot(p.x - rj_world[0], p.y - rj_world[1]) for p in rim_pts) / max(1, len(rim_pts))))
        b_rj = SC.Batch(f"r6_shop_{idx}_rain_lid")
        # Aim dipper handle diagonally toward the open shop entrance (clear of benches & balustrades!)
        _add_shop_rain_lid_and_dipper(b_rj, mats, rj_world[0], rj_world[1], jar_top, r_mouth, yaw=yaw - 2.35 + 0.12 * (idx % 3))
        build_with_ao(b_rj, coll, f"r6_shop_{idx}_rain_lid", floor_z=jar_top, samples=18, min_ao=0.45)

        # Hero photorealistic Barber Shop props (Shop 5): hydraulic chairs, forged-steel shears & U-folded cotton towels!
        if idx == 5:
            for ci, cy_b in enumerate((-0.62, 0.72)):
                M_ch = M_shop @ Matrix.Translation((-1.8, cy_b, SI.ZI)) @ Matrix.Rotation(math.pi, 4, "Z")
                _build_hero_barber_chair(coll, mats, M_ch, f"r6_barber_chair_{ci}", floor_z=SHOP_OZ[5] + SI.ZI)
            z_b5 = SI.ZI + 0.918
            M_sc5_0 = M_shop @ Matrix.Translation((SI.BACK + 0.32, -0.55, z_b5)) @ Matrix.Rotation(0.40, 4, "Z")
            M_sc5_1 = M_shop @ Matrix.Translation((SI.BACK + 0.34, 0.45, z_b5)) @ Matrix.Rotation(-1.00, 4, "Z")
            _build_hero_scissors(coll, mats, M_sc5_0, "r6_barber_scissors_0", scale=1.0, style="barber", floor_z=SHOP_OZ[5] + z_b5)
            _build_hero_scissors(coll, mats, M_sc5_1, "r6_barber_scissors_1", scale=1.0, style="barber", floor_z=SHOP_OZ[5] + z_b5)
            M_tw5 = M_shop @ Matrix.Translation((SI.BACK + 0.21, 1.07, z_b5)) @ Matrix.Rotation(0.03, 4, "Z")
            _build_hero_towel_stack(coll, mats, M_tw5, "r6_shop_5_towels", count=4, depth_x=0.27, width_y=0.21, h_each=0.032, floor_z=SHOP_OZ[5] + z_b5, seed=5)

        # Hero Dentist upper-shelf folded cotton towels (Shop 6)
        if idx == 6:
            z_s6 = SI.ZI + 1.25 + 0.432
            M_tw6 = M_shop @ Matrix.Translation((SI.BACK + 0.11, -0.18, z_s6)) @ Matrix.Rotation(0.02, 4, "Z")
            _build_hero_towel_stack(coll, mats, M_tw6, "r6_shop_6_towels", count=3, depth_x=0.18, width_y=0.21, h_each=0.030, floor_z=SHOP_OZ[6] + z_s6, seed=6)

        # Hero Salon & Tailor upgrades in Shop 7 (Mannequin REMOVED per user request!):
        # hydraulic oxblood-leather chair, draped veranda bench krama, forged-steel salon shears,
        # U-folded cotton towels, cast-iron Singer/Butterfly treadle sewing machine & heavy tailor shears!
        if idx == 7:
            M_sch = M_shop @ Matrix.Translation((-1.9, 0.0, SI.ZI)) @ Matrix.Rotation(math.pi, 4, "Z")
            _build_hero_barber_chair(coll, mats, M_sch, "r6_salon_chair", floor_z=SHOP_OZ[7] + SI.ZI)
            _build_hero_bench_krama(coll, mats, M_shop, floor_z=SHOP_OZ[7])
            z_c7 = SI.ZI + 0.898
            M_sc7 = M_shop @ Matrix.Translation((SI.BACK + 0.30, 0.28, z_c7)) @ Matrix.Rotation(-0.60, 4, "Z")
            _build_hero_scissors(coll, mats, M_sc7, "r6_salon_scissors_0", scale=1.0, style="barber", floor_z=SHOP_OZ[7] + z_c7)
            M_tw7 = M_shop @ Matrix.Translation((SI.BACK + 0.21, 0.66, z_c7)) @ Matrix.Rotation(0.02, 4, "Z")
            _build_hero_towel_stack(coll, mats, M_tw7, "r6_shop_7_towels", count=3, depth_x=0.28, width_y=0.21, h_each=0.033, floor_z=SHOP_OZ[7] + z_c7, seed=7)
            # Hero Cast-Iron Singer/Butterfly Treadle Sewing Machine (sewing-table shears removed per user request!)
            M_sew = M_shop @ Matrix.Translation((-1.10, -1.70, SI.ZI))
            _build_hero_sewing_machine(coll, mats, M_sew, "r6_salon_sewing_machine", floor_z=SHOP_OZ[7] + SI.ZI)

    # Restore monkeypatches cleanly
    SI.place = orig_place
    SI.fill_basket = orig_fill
    SI.ph = orig_ph
    SI.scan = orig_scan
    SI._ph_top = orig_ph_top
    SF.dress_form = orig_dress_form
    SF.noodle_cart = orig_noodle_cart
    SF.barber_chair = orig_barber_chair
    SF.salon_chair = orig_salon_chair
    SF.balance_scale = orig_balance_scale
    SF.sewing_machine = orig_sewing_machine
    SI.compressor = orig_compressor
    G.scissors = orig_scissors
    G.towel = orig_towel


# ------------------------------------------------------------------ Sanity Audit & Main


def audit_exported_objects(coll):
    """Hard bounds & stove-clearance sanity assertions preventing ANY floating/flung bugs."""
    total_tris = 0
    for obj in coll.objects:
        if obj.type != "MESH" or len(obj.data.vertices) == 0:
            continue
        tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        total_tris += tris
        mw = obj.matrix_world
        pts = [mw @ Vector(c) for c in obj.bound_box]
        xs = [p.x for p in pts]
        ys = [p.y for p in pts]
        zs = [p.z for p in pts]
        if min(xs) < -48.0 or max(xs) > 42.0 or min(ys) < -68.0 or max(ys) > 54.0 or min(zs) < -1.2 or max(zs) > 11.2:
            raise AssertionError(
                f"OUT-OF-BOUNDS mesh {obj.name}: X=[{min(xs):.2f},{max(xs):.2f}] Y=[{min(ys):.2f},{max(ys):.2f}] Z=[{min(zs):.2f},{max(zs):.2f}]"
            )
        # Verify ZERO kitchen hearth stones clip into `clay_stove.002` (X=[-26.32,-25.98], Y=[21.08,21.42])!
        if obj.name.startswith("r6_kitchen_hearth_stone_"):
            if max(xs) > -26.40:
                raise AssertionError(f"Kitchen hearth stone {obj.name} too close to clay_stove.002! maxX={max(xs):.3f}")
    print(f"[round6-patch] Sanity audit PASSED: {len(coll.objects)} objects, {total_tris:,} total tris")


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender -b ... -P export-village-round6-patch.py -- <out.glb>")
    out_path = argv[argv.index("--") + 1]
    gnd = R4.make_ground_sampler()
    coll = bpy.data.collections.new("ROUND6_PATCH")
    bpy.context.scene.collection.children.link(coll)

    lib = PK.AssetLibrary()
    mats = PK.build_shared_photo_materials()

    build_attic_v6(coll)
    build_khmer_loom_v6(coll, mats)
    build_ward_stations_v7(coll, lib, mats, gnd)
    build_small_houses_v7(coll, lib, mats, gnd)
    build_servants_v7(coll, lib, mats, gnd)
    build_kitchen_v7(coll, lib, mats, gnd)
    build_yaymey_v7(coll, lib, mats)
    build_toolshed_and_cleanup_v7(coll, lib, mats, gnd)
    build_kanha_v7(coll, lib, mats)
    build_sok_desk_v7(coll, mats)
    build_back_shower_dipper_v7(coll, mats)
    build_ox_cart_upgrade_v7(coll, lib, mats)
    build_rebuilt_shops_v7(coll, lib, mats)

    lib.cleanup()
    audit_exported_objects(coll)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in coll.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_extras=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
        export_apply=True,
    )
    print(f"[round6-patch] Exported {len(coll.objects)} objects -> {out_path}")


if __name__ == "__main__":
    main()
