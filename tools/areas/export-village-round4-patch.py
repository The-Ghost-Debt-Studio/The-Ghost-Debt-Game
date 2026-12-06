"""Headless Blender exporter for Episode 1 Village Round-4 Realism & Bugfix Pass.

Builds high-detail, photorealistic, non-cartoon 3D meshes and colliders in Blender space
(X east, Y north, Z up; converted to Babylon space on glTF load where bab_x = -bl_x,
bab_y = bl_z, bab_z = -bl_y) using `__stub__<MaterialName>` materials that
`tools/areas/apply-village-round4-patch.mjs` rebinds onto the target GLB's real PBR materials:

  1. Image 1 — Other village houses (`fs_servants`, `fs_kitchen`, `fs_barn`, `fs_toolshed`,
     `wy_byre`, `wy_granary`):
     - Replaces floating-rope `straw_mat.002` & `straw_mat.003` with grounded spiral-rolled
       Khmer reed mats bound with rattan twine.
     - Upgrades exterior & interior of Servants' Hut, Kitchen House, Rice Barn, Tool Shed,
       Buffalo Byre, and Small Granary (sleeping platform, charcoal brazier, hanging racks
       properly tied to rafters, chopping block & cleaver, stone mortar, buffalo yoke,
       fodder manger, workbench, propped bamboo shutters, gable finials, flat-tread ladders
       with handrails, stilt cross-bracing).
  2. Image 2 — Hidden Roof Room (Attic) & Loft Stair:
     - Full continuous weathered planked attic floor + 4 seamless floor colliders around
       the hatch cutout + 4 gable/eave boundary colliders -> 100% free walking everywhere!
     - Rebuilt heavy Cambodian hardwood loft stair (`attic_ladder`) with twin chamfered
       stringers, 10 wide grooved flat treads, iron tie-bolts, handrail, and 3-sided attic
       hatch safety curb & grab-post.
     - Exposed timber king-post roof trusses & collar beams overhead.
     - Replaces cartoon blue-grey mannequin (`attic_form_*`) & flat `dress_attic_hp_cotton`
       with a carved wooden tailor's tripod form under softly sculpted dusty linen, plus
       a camphorwood heirloom trunk with iron straps, detailed spiral-rolled reed mats,
       and neatly arranged eave storage keeping the central floor wide open.
  3. Images 3 & 4 — Yay Mey's Room (locked door in Act 1) & Bed Blankets:
     - Replaces all 3 flat blue-grey cotton boxes (`dress_yaymey_hp_cotton`,
       `dress_bedroom_hp_cotton`, `dress_vuthy_hp_cotton`) with softly sculpted folded
       Khmer cotton quilts with organic creases and draped overhang.
     - Relocates & rebuilds Yay Mey's entire betel set onto a carved dark-teak low bedside
       table (`តុទាប`) clear of the pillows & mosquito net (lacquer tray, hammered-brass
       domed betel box, lime pot, areca mortar & pestle, betel leaves & nuts, floor spittoon).
     - Rebuilds `yaymey_water_pot` & `yaymey_cup` into a high-detail hand-thrown Cambodian
       terracotta drinking water jar (`ក្អមទឹក`) on a braided rattan ring with wooden lid
       and carved dark coconut-shell water dipper (`ត្រឡោកដូង`) with bamboo handle.
     - Relocates `yaymey_walking_stick` leaned neatly beside her chest + adds rolled spare
       reed mat, wooden sandals, and woven bamboo basket.
  4. Image 5 — Traditional Cambodian Silk Weaving Loom (`ម៉ាស៊ីនត្បាញ` / `កីត្បាញ`):
     - Rebuilds the loom in the loom room from authentic Khmer reference anatomy:
       mortised hardwood frame on sleeper sills, back warp beam with wooden ratchet gear,
       pawl & hanging counterweight stone, bamboo lease rods, overhead pulley rockers,
       dual heald harnesses with 44 fine heddle cords forming a real open shed, suspended
       swinging batten with 52 split-bamboo reed teeth, woven Hol silk cloth over the
       breast beam & lower cloth beam with bamboo temple stretcher, 40 fine 3D warp threads,
       2 carved boat shuttles with wound silk quills, asymmetrically angled foot treadles
       physically tied to the harnesses, built-in weaver's bench, and a companion bamboo
       silk-winding wheel (`រហាត់រវៃអំបោះ`) & bobbin rack beside the loom.

Run:
    /opt/homebrew/bin/blender -b art-source/blender/ep1/ep1_area_village.blend \
        -P tools/areas/export-village-round4-patch.py -- /tmp/village_round4_patch.glb
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))

from kit import plain  # noqa: E402

FLOOR = 2.5
ZW = 5.10
JZ = ZW + 0.14  # 5.24 (attic joist top)
ATTIC_Z = JZ + 0.025  # 5.265 (attic floor top)
HATCH = (-5.65, -4.95, 19.3, 20.0)  # Blender x0, x1, y0, y1

_STUBS = {}
# Faces meeting at more than this angle get split (hard) normals; rounder parts stay smooth.
SHARP_DEG = 50.0


def stub_mat(name):
    if name not in _STUBS:
        _STUBS[name] = plain(f"__stub__{name}", (0.5, 0.5, 0.5), rough=0.65)
    return _STUBS[name]


# ------------------------------------------------------------------ Ground raycast helper


def make_ground_sampler():
    ground = bpy.data.objects.get("ground")
    if not ground:
        return lambda x, y: 0.0
    inv = ground.matrix_world.inverted()
    mw = ground.matrix_world
    rot_inv = inv.to_3x3()

    def gnd(x, y):
        o = inv @ Vector((x, y, 25.0))
        d = (rot_inv @ Vector((0.0, 0.0, -1.0))).normalized()
        ok, loc, _n, _idx = ground.ray_cast(o, d)
        if ok:
            return (mw @ loc).z
        return 0.0

    return gnd


# ------------------------------------------------------------------ BMesh builders


class PartBatch:
    """Collects geometry per material name and builds clean UV-mapped meshes."""

    def __init__(self, prefix, coll):
        self.prefix = prefix
        self.coll = coll
        self.bms = {}

    def bm(self, mat_name):
        if mat_name not in self.bms:
            self.bms[mat_name] = bmesh.new()
        return self.bms[mat_name]

    def box(self, mat_name, size, center, rot=(0.0, 0.0, 0.0), bevel=0.0):
        bm = self.bm(mat_name)
        m = (
            Matrix.Translation(Vector(center))
            @ Euler(rot, "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        if bevel > 0.0:
            verts = res["verts"]
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(
                bm,
                geom=edges,
                offset=bevel,
                offset_type="OFFSET",
                segments=2,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

    def beam(self, mat_name, p0, p1, w, h, bevel=0.0):
        """Rectangular beam from p0 to p1 with cross-section w (side) x h (up/normal)."""
        v0, v1 = Vector(p0), Vector(p1)
        d = v1 - v0
        L = d.length
        if L < 1e-5:
            return
        dn = d / L
        up = Vector((0.0, 0.0, 1.0))
        if abs(dn.dot(up)) > 0.98:
            up = Vector((0.0, 1.0, 0.0))
        side = dn.cross(up).normalized()
        nrm = side.cross(dn).normalized()
        rot_m = Matrix((dn, side, nrm)).transposed().to_4x4()
        m = (
            Matrix.Translation((v0 + v1) * 0.5)
            @ rot_m
            @ Matrix.Diagonal((L, w, h, 1.0))
        )
        bm = self.bm(mat_name)
        res = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        if bevel > 0.0:
            edges = list({e for v in res["verts"] for e in v.link_edges})
            bmesh.ops.bevel(
                bm,
                geom=edges,
                offset=bevel,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

    def cyl(self, mat_name, p0, p1, r0, r1=None, segs=12, cap=True):
        if r1 is None:
            r1 = r0
        v0, v1 = Vector(p0), Vector(p1)
        d = v1 - v0
        L = d.length
        if L < 1e-5:
            return
        dn = d / L
        z_axis = Vector((0.0, 0.0, 1.0))
        q = z_axis.rotation_difference(dn)
        m = Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4()
        bmesh.ops.create_cone(
            self.bm(mat_name),
            cap_ends=cap,
            cap_tris=False,
            segments=segs,
            radius1=r0,
            radius2=r1,
            depth=L,
            matrix=m,
        )

    def tube(self, mat_name, pts, radius, segs=8, cap=False):
        """Swept polyline tube."""
        if len(pts) < 2:
            return
        bm = self.bm(mat_name)
        vecs = [Vector(p) for p in pts]
        rings = []
        for i, p in enumerate(vecs):
            if i == 0:
                t = (vecs[1] - vecs[0]).normalized()
            elif i == len(vecs) - 1:
                t = (vecs[-1] - vecs[-2]).normalized()
            else:
                t = ((vecs[i] - vecs[i - 1]).normalized() + (vecs[i + 1] - vecs[i]).normalized())
                if t.length < 1e-5:
                    t = (vecs[i + 1] - vecs[i]).normalized()
                else:
                    t.normalize()
            up = Vector((0.0, 0.0, 1.0))
            if abs(t.dot(up)) > 0.96:
                up = Vector((1.0, 0.0, 0.0))
            u = t.cross(up).normalized()
            v = t.cross(u).normalized()
            ring = []
            for s in range(segs):
                a = s * math.tau / segs
                vp = p + (u * math.cos(a) + v * math.sin(a)) * radius
                ring.append(bm.verts.new(vp))
            rings.append(ring)
        for i in range(len(rings) - 1):
            rA, rB = rings[i], rings[i + 1]
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((rA[s], rA[sn], rB[sn], rB[s]))
        if cap:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])

    def lathe(self, mat_name, profile, center, rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0), segs=24, double_sided=False):
        """Revolves [(r, z), ...] around local Z, transformed to world."""
        bm = self.bm(mat_name)
        xf = (
            Matrix.Translation(Vector(center))
            @ Euler(rot, "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        )
        rings = []
        for r, z in profile:
            if r <= 1e-5:
                v = bm.verts.new(xf @ Vector((0.0, 0.0, z)))
                rings.append([v])
            else:
                ring = []
                for s in range(segs):
                    a = s * math.tau / segs
                    ring.append(bm.verts.new(xf @ Vector((r * math.cos(a), r * math.sin(a), z))))
                rings.append(ring)
        for i in range(len(rings) - 1):
            rA, rB = rings[i], rings[i + 1]
            if len(rA) == 1 and len(rB) == 1:
                continue
            elif len(rA) == 1:
                c = rA[0]
                for s in range(segs):
                    sn = (s + 1) % segs
                    bm.faces.new((c, rB[sn], rB[s]))
            elif len(rB) == 1:
                c = rB[0]
                for s in range(segs):
                    sn = (s + 1) % segs
                    bm.faces.new((rA[s], rA[sn], c))
            else:
                for s in range(segs):
                    sn = (s + 1) % segs
                    bm.faces.new((rA[s], rA[sn], rB[sn], rB[s]))
        if double_sided:
            # Handled via outer+inner profile; kept as param for clarity
            pass

    def grid(self, mat_name, fn, nu, nv, uv_fn=None, wrap_u=False, double_sided=False):
        """Parametric surface grid fn(u, v) -> (x, y, z) for u, v in [0, 1]."""
        bm = self.bm(mat_name)
        uv_layer = bm.loops.layers.uv.verify()
        cols = nu if wrap_u else nu + 1
        verts = []
        for j in range(nv + 1):
            v = j / nv
            row = []
            for i in range(cols):
                u = i / nu
                row.append(bm.verts.new(Vector(fn(u, v))))
            verts.append(row)

        def make_face(v0, v1, v2, v3, uv0, uv1, uv2, uv3):
            try:
                f = bm.faces.new((v0, v1, v2, v3))
                for lp, uv in zip(f.loops, (uv0, uv1, uv2, uv3)):
                    lp[uv_layer].uv = uv
            except ValueError:
                pass

        for j in range(nv):
            v0, v1 = j / nv, (j + 1) / nv
            for i in range(nu):
                i_next = (i + 1) % nu if wrap_u else i + 1
                u0, u1 = i / nu, (i + 1) / nu
                uv0 = uv_fn(u0, v0) if uv_fn else (u0, v0)
                uv1 = uv_fn(u1, v0) if uv_fn else (u1, v0)
                uv2 = uv_fn(u1, v1) if uv_fn else (u1, v1)
                uv3 = uv_fn(u0, v1) if uv_fn else (u0, v1)
                make_face(verts[j][i], verts[j][i_next], verts[j + 1][i_next], verts[j + 1][i], uv0, uv1, uv2, uv3)
                if double_sided:
                    make_face(verts[j][i_next], verts[j][i], verts[j + 1][i], verts[j + 1][i_next], uv1, uv0, uv3, uv2)

    def torus(self, mat_name, center, axis, major_r, minor_r, n=18, m=8):
        """Torus ring aligned to axis."""
        bm = self.bm(mat_name)
        ax = Vector(axis).normalized()
        up = Vector((0.0, 0.0, 1.0))
        if abs(ax.dot(up)) > 0.95:
            up = Vector((1.0, 0.0, 0.0))
        u = ax.cross(up).normalized()
        v = ax.cross(u).normalized()
        c = Vector(center)
        rings = []
        for i in range(n):
            phi = i * math.tau / n
            rad_dir = u * math.cos(phi) + v * math.sin(phi)
            ring_c = c + rad_dir * major_r
            ring = []
            for j in range(m):
                th = j * math.tau / m
                p = ring_c + (rad_dir * math.cos(th) + ax * math.sin(th)) * minor_r
                ring.append(bm.verts.new(p))
            rings.append(ring)
        for i in range(n):
            rA, rB = rings[i], rings[(i + 1) % n]
            for j in range(m):
                jn = (j + 1) % m
                bm.faces.new((rA[j], rB[j], rB[jn], rA[jn]))

    def build(self, uv_scale_map=None, keep_uv_mats=None):
        uv_scale_map = uv_scale_map or {}
        keep_uv_mats = set(keep_uv_mats or ())
        objs = []
        for mat_name, bm in self.bms.items():
            if len(bm.verts) == 0 or len(bm.faces) == 0:
                bm.free()
                continue
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            if mat_name not in keep_uv_mats:
                uv_layer = bm.loops.layers.uv.verify()
                sc = uv_scale_map.get(mat_name, 1.0)
                # Faces tagged by `tag_explicit_uv` (round 5) keep the UVs they were built with.
                xuv = bm.faces.layers.int.get("xuv")
                for f in bm.faces:
                    if xuv is not None and f[xuv]:
                        continue
                    n = f.normal
                    ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
                    for lp in f.loops:
                        co = lp.vert.co
                        if az >= ax and az >= ay:
                            lp[uv_layer].uv = (co.x * sc, co.y * sc)
                        elif ax >= ay:
                            lp[uv_layer].uv = (co.y * sc, co.z * sc)
                        else:
                            lp[uv_layer].uv = (co.x * sc, co.z * sc)
            safe = mat_name.replace(".", "_")
            obj_name = f"{self.prefix}_{safe}"
            mesh = bpy.data.meshes.new(obj_name)
            bm.to_mesh(mesh)
            bm.free()
            mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
            # Round 5 fix: split normals at hard edges (box corners, cylinder caps). Fully
            # smooth normals bled the caps' axial normals along every roll, post and plank,
            # which lit one end of each part pitch black.
            mesh.set_sharp_from_angle(angle=math.radians(SHARP_DEG))
            mesh.materials.append(stub_mat(mat_name))
            obj = bpy.data.objects.new(obj_name, mesh)
            self.coll.objects.link(obj)
            objs.append(obj)
        return objs


def make_collider_box(coll, name, x0, x1, y0, y1, z0, z1, surface="teak"):
    bm = bmesh.new()
    cx, cy, cz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
    sx, sy, sz = max(0.01, x1 - x0), max(0.01, y1 - y0), max(0.01, z1 - z0)
    m = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj["surface"] = surface
    coll.objects.link(obj)
    return obj


# ------------------------------------------------------------------ Shared realistic Khmer prop helpers


def add_rolled_reed_mat(pb, cx, cy, z_floor, length=0.92, radius=0.072, yaw=0.0):
    """Realistic spiral-rolled Khmer reed mat (`កន្ទេលមូរ`) with twin rattan twine ties (zero floating ropes!)."""
    dx, dy = math.cos(yaw), math.sin(yaw)
    nx, ny = -dy, dx
    zc = z_floor + radius
    p0 = (cx - dx * length * 0.5, cy - dy * length * 0.5, zc)
    p1 = (cx + dx * length * 0.5, cy + dy * length * 0.5, zc)
    # Outer rolled reed body
    pb.cyl("M_reed_mat", p0, p1, radius, radius * 0.98, segs=18, cap=True)
    # Concentric recessed inner spiral end-rings visible on both ends
    for end_s in (-1.0, 1.0):
        ex = cx + dx * end_s * (length * 0.5 + 0.002)
        ey = cy + dy * end_s * (length * 0.5 + 0.002)
        for rr in (radius * 0.72, radius * 0.44):
            pb.torus("M_rk_rattan", (ex, ey, zc), (dx, dy, 0.0), rr, 0.0045, n=14, m=5)
    # Two braided rattan twine ties wrapped tight around the rolled mat
    for t in (-0.28, 0.28):
        tx = cx + dx * length * t
        ty = cy + dy * length * t
        for k in (-0.009, 0.009):
            pb.torus(
                "M_rk_rattan",
                (tx + dx * k, ty + dy * k, zc),
                (dx, dy, 0.0),
                radius + 0.004,
                0.0055,
                n=18,
                m=6,
            )
        # Small tied knot resting neatly on top-side of the roll
        pb.box("M_rk_rattan", (0.022, 0.022, 0.016), (tx + nx * radius * 0.7, ty + ny * radius * 0.7, zc + radius * 0.7), rot=(0, 0, yaw), bevel=0.004)


def add_folded_cotton_quilt(pb, cx, cy, z_base, sx=0.76, sy=0.68, yaw=0.0, mat="M_hp_cotton"):
    """Softly sculpted multi-layer folded Khmer woven cotton quilt (replaces flat blue-grey boxes!)."""
    cos_y, sin_y = math.cos(yaw), math.sin(yaw)

    def to_world(lx, ly, lz):
        return (cx + cos_y * lx - sin_y * ly, cy + sin_y * lx + cos_y * ly, z_base + lz)

    # Bottom fold layer + upper folded-back flap with soft organic cloth ripples
    for layer, (lx0, lx1, ly0, ly1, h_base, h_thick, phase) in enumerate((
        (-sx * 0.5, sx * 0.5, -sy * 0.5, sy * 0.5, 0.004, 0.036, 0.0),
        (-sx * 0.44, sx * 0.46, -sy * 0.45, sy * 0.34, 0.038, 0.032, 1.7),
    )):
        def surf(u, v, lx0=lx0, lx1=lx1, ly0=ly0, ly1=ly1, hb=h_base, ht=h_thick, ph=phase):
            lx = lx0 + (lx1 - lx0) * u
            ly = ly0 + (ly1 - ly0) * v
            # Soft rounded folded pillow-like edges
            ex = math.sin(u * math.pi)
            ey = math.sin(v * math.pi)
            edge = (ex * ey) ** 0.32
            ripple = (
                0.006 * math.sin(u * 11.0 + v * 4.5 + ph)
                + 0.004 * math.cos(v * 9.5 - u * 5.0 + ph * 0.7)
            )
            lz = hb + ht * edge + ripple * edge
            return to_world(lx, ly, max(0.002, lz))

        pb.grid(mat, surf, 18, 16, uv_fn=lambda u, v: (u * 1.4, v * 1.4))


def add_khmer_water_jar_and_dipper(pb, cx, cy, z_base, scale=1.0, yaw=0.4):
    """High-detail hand-thrown Cambodian terracotta drinking water jar (`ក្អមទឹក`)
    seated on a braided rattan coaster ring, with carved wooden lid and dark coconut-shell
    ladle (`ត្រឡោកដូង`) on a bamboo handle."""
    s = scale
    # Braided rattan coaster ring on the floor
    pb.torus("M_rk_rattan", (cx, cy, z_base + 0.011 * s), (0.0, 0.0, 1.0), 0.105 * s, 0.011 * s, n=22, m=8)
    # Hand-thrown terracotta water jar (`ក្អមទឹក`) — smooth curved profile with flared mouth & neck collar
    profile = [
        (0.0, 0.005 * s),
        (0.088 * s, 0.005 * s),
        (0.118 * s, 0.038 * s),
        (0.148 * s, 0.095 * s),
        (0.156 * s, 0.148 * s),
        (0.142 * s, 0.195 * s),
        (0.106 * s, 0.232 * s),
        (0.068 * s, 0.256 * s),
        (0.062 * s, 0.278 * s),
        (0.076 * s, 0.296 * s),
        (0.082 * s, 0.304 * s),
        (0.074 * s, 0.308 * s),
        (0.056 * s, 0.292 * s),
        (0.054 * s, 0.255 * s),
    ]
    pb.lathe("M_clay", profile, (cx, cy, z_base), segs=28)
    # Raised incised decorative clay shoulder cordons
    pb.torus("M_clay", (cx, cy, z_base + 0.212 * s), (0.0, 0.0, 1.0), 0.126 * s, 0.006 * s, n=24, m=6)
    pb.torus("M_clay", (cx, cy, z_base + 0.236 * s), (0.0, 0.0, 1.0), 0.101 * s, 0.005 * s, n=24, m=6)
    # Turned wooden saucer lid resting slightly askew atop the jar mouth
    lid_z = z_base + 0.308 * s
    lid_prof = [
        (0.0, 0.0),
        (0.066 * s, 0.0),
        (0.084 * s, 0.008 * s),
        (0.084 * s, 0.017 * s),
        (0.042 * s, 0.022 * s),
        (0.014 * s, 0.026 * s),
        (0.018 * s, 0.044 * s),
        (0.0, 0.048 * s),
    ]
    pb.lathe("M_hr_dark_teak", lid_prof, (cx + 0.012 * s, cy - 0.008 * s, lid_z), rot=(0.04, -0.05, 0.0), segs=20)

    # Polished dark coconut-shell water ladle (`ត្រឡោកដូង`) resting beside the jar on the floor
    dx, dy = math.cos(yaw), math.sin(yaw)
    cup_x, cup_y = cx + dx * 0.21 * s, cy + dy * 0.21 * s
    cup_prof = [
        (0.0, 0.0),
        (0.028 * s, 0.004 * s),
        (0.052 * s, 0.024 * s),
        (0.058 * s, 0.052 * s),
        (0.054 * s, 0.066 * s),
        (0.049 * s, 0.066 * s),
        (0.047 * s, 0.044 * s),
        (0.026 * s, 0.016 * s),
        (0.0, 0.010 * s),
    ]
    pb.lathe("M_coconut", cup_prof, (cup_x, cup_y, z_base), segs=18)
    # Slender curved bamboo handle pinned through the coconut bowl
    hx0 = (cup_x - dy * 0.04 * s, cup_y + dx * 0.04 * s, z_base + 0.056 * s)
    hx1 = (cup_x - dy * 0.24 * s, cup_y + dx * 0.24 * s, z_base + 0.016 * s)
    pb.cyl("M_rk_bamboo", hx0, hx1, 0.0075 * s, 0.0065 * s, segs=8)


def add_flat_tread_ladder(pb, foot, top, width=0.46, tread_step=0.26, handrail_side=1, mat_wood="M_rk_hewn", mat_tread="M_rk_boards", mat_iron="M_hr_cast_iron"):
    """Realistic Cambodian carpentry ladder / loft stair with chamfered stringers, flat wide
    wooden treads, iron tie-bolts, and optional wooden handrail."""
    f, t = Vector(foot), Vector(top)
    run = t - f
    L = run.length
    d = run / L
    side = d.cross(Vector((0.0, 0.0, 1.0)))
    side = side.normalized() if side.length > 1e-5 else Vector((1.0, 0.0, 0.0))
    hw = width * 0.5
    # Twin heavy chamfered stringers
    for sgn in (-1.0, 1.0):
        p0 = f + side * (sgn * hw)
        p1 = t + side * (sgn * hw)
        pb.beam(mat_wood, p0, p1, 0.036, 0.115, bevel=0.004)
        # Forged iron anchor brackets at top & foot
        pb.box(mat_iron, (0.048, 0.075, 0.022), (p0.x, p0.y, p0.z + 0.011))
        pb.box(mat_iron, (0.048, 0.075, 0.022), (p1.x, p1.y, p1.z - 0.018))
    # Horizontal wide flat stair treads mortised cleanly between stringers
    n = max(4, int(L / tread_step))
    horiz_dir = Vector((d.x, d.y, 0.0))
    horiz_dir = horiz_dir.normalized() if horiz_dir.length > 1e-5 else Vector((0.0, 1.0, 0.0))
    tread_yaw = math.atan2(horiz_dir.y, horiz_dir.x)
    for k in range(1, n):
        frac = k / n
        c = f + run * frac
        pb.box(mat_tread, (0.125, width - 0.02, 0.028), c, rot=(0.0, 0.0, tread_yaw), bevel=0.004)
        # Iron tie-rod beneath every 3rd tread
        if k % 3 == 0:
            pb.cyl(mat_iron, c - side * (hw + 0.025) - Vector((0, 0, 0.022)), c + side * (hw + 0.025) - Vector((0, 0, 0.022)), 0.006, segs=6)
    # Optional sturdy side handrail with 3 vertical stanchions
    if handrail_side != 0:
        hs = side * (handrail_side * (hw + 0.035))
        rail_h = Vector((0.0, 0.0, 0.82))
        pb.beam(mat_wood, f + hs + rail_h, t + hs + rail_h, 0.034, 0.042, bevel=0.006)
        for frac in (0.12, 0.52, 0.90):
            base = f + run * frac + hs
            pb.beam(mat_wood, base, base + rail_h, 0.030, 0.030, bevel=0.003)


# ------------------------------------------------------------------ 1. YAY MEY'S ROOM & FOLDED QUILTS (Images 3 & 4)


def build_yaymey_and_quilts(coll):
    # A. Replace ALL 3 flat blue-grey cotton boxes across main house with sculpted folded quilts
    #    (kept in separate per-room PartBatches for tight spatial batching & frustum culling!)
    for tag, qx, qy, qsx, qsy, qyaw in (
        ("r4_yaymey_quilt", -3.55, 13.78, 0.72, 0.66, 0.06),
        ("r4_bedroom_quilt", -5.15, 29.15, 0.68, 0.74, -0.05),
        ("r4_vuthy_quilt", 4.55, 18.30, 0.70, 0.74, 0.08),
    ):
        qpb = PartBatch(tag, coll)
        add_folded_cotton_quilt(qpb, qx, qy, FLOOR, sx=qsx, sy=qsy, yaw=qyaw, mat="M_hp_cotton")
        qpb.build(keep_uv_mats={"M_hp_cotton"})

    pb = PartBatch("r4_yaymey", coll)

    # B. Yay Mey's carved dark-teak low Khmer bedside table (`តុទាប`) beside the mat (clear of net x=-4.10!)
    #    Blender x=-4.58, y=12.75, z=2.50 (Babylon x=4.58, z=-12.75)
    tx, ty = -4.60, 12.76
    th = 0.28
    # Table top with mitered moulded edge
    pb.box("M_hr_dark_teak", (0.58, 0.44, 0.028), (tx, ty, FLOOR + th - 0.014), bevel=0.005)
    # Recessed decorative apron rails & carved corner legs
    pb.box("M_hr_dark_teak", (0.52, 0.024, 0.055), (tx, ty - 0.18, FLOOR + th - 0.052))
    pb.box("M_hr_dark_teak", (0.52, 0.024, 0.055), (tx, ty + 0.18, FLOOR + th - 0.052))
    pb.box("M_hr_dark_teak", (0.024, 0.36, 0.055), (tx - 0.25, ty, FLOOR + th - 0.052))
    pb.box("M_hr_dark_teak", (0.024, 0.36, 0.055), (tx + 0.25, ty, FLOOR + th - 0.052))
    for lx in (-0.245, 0.245):
        for ly in (-0.175, 0.175):
            pb.box("M_hr_dark_teak", (0.036, 0.036, th - 0.02), (tx + lx, ty + ly, FLOOR + (th - 0.02) * 0.5), bevel=0.004)
    # Lower slatted shelf
    pb.box("M_house_teak", (0.48, 0.34, 0.018), (tx, ty, FLOOR + 0.075), bevel=0.003)

    # C. Detailed Cambodian Betel-Chewing Set (`ឈុតស្លាម្លូ`) seated cleanly ON the bedside table!
    tz = FLOOR + th
    # Scalloped round antique vermilion-and-black Khmer lacquer tray (`ថាសស្លា`)
    tray_prof = [
        (0.0, 0.0),
        (0.145, 0.0),
        (0.165, 0.014),
        (0.185, 0.032),
        (0.190, 0.036),
        (0.176, 0.038),
        (0.156, 0.014),
        (0.0, 0.014),
    ]
    pb.lathe("M_red_lacquer", tray_prof, (tx - 0.04, ty, tz), segs=24)
    # Tarnished brass rim accent around lacquer tray
    pb.torus("M_brass", (tx - 0.04, ty, tz + 0.036), (0.0, 0.0, 1.0), 0.183, 0.0035, n=24, m=6)
    # Domed antique hammered-brass betel box (`ប្រអប់ស្លា`) with finial knob
    bx, by = tx - 0.09, ty - 0.03
    box_prof = [
        (0.0, 0.0),
        (0.046, 0.0),
        (0.054, 0.012),
        (0.058, 0.048),
        (0.055, 0.058),
        (0.048, 0.072),
        (0.028, 0.086),
        (0.010, 0.092),
        (0.013, 0.104),
        (0.0, 0.108),
    ]
    pb.lathe("M_brass", box_prof, (bx, by, tz + 0.014), segs=20)
    # Small hammered-brass lime pot (`ប្រអប់កំបោរ`)
    lx_p, ly_p = tx + 0.03, ty - 0.05
    lime_prof = [
        (0.0, 0.0),
        (0.028, 0.0),
        (0.036, 0.018),
        (0.034, 0.046),
        (0.026, 0.056),
        (0.030, 0.062),
        (0.0, 0.062),
    ]
    pb.lathe("M_brass", lime_prof, (lx_p, ly_p, tz + 0.014), segs=18)
    # Cylindrical brass betel-nut pounding mortar (`បំពង់បុកស្លា`) & wood-handled iron pestle
    mx, my = tx + 0.02, ty + 0.06
    mort_prof = [
        (0.0, 0.0),
        (0.026, 0.0),
        (0.028, 0.014),
        (0.024, 0.058),
        (0.030, 0.076),
        (0.024, 0.078),
        (0.018, 0.032),
        (0.0, 0.030),
    ]
    pb.lathe("M_brass", mort_prof, (mx, my, tz + 0.014), segs=18)
    pb.cyl("M_hr_cast_iron", (mx, my, tz + 0.046), (mx + 0.012, my + 0.014, tz + 0.125), 0.0055, 0.0045, segs=8)
    pb.cyl("M_hr_dark_teak", (mx + 0.012, my + 0.014, tz + 0.122), (mx + 0.018, my + 0.021, tz + 0.165), 0.0085, 0.010, segs=10)
    # Small ceramic cup beside tray on the table
    pb.lathe("M_clay", [(0, 0), (0.026, 0), (0.036, 0.035), (0.038, 0.058), (0.034, 0.060), (0.030, 0.035), (0, 0.008)], (tx + 0.20, ty + 0.05, tz), segs=16)

    # D. Flared antique hammered-brass spittoon (`កន្ថោរ`) seated cleanly ON THE FLOOR beside the table
    sp_prof = [
        (0.0, 0.0),
        (0.062, 0.0),
        (0.082, 0.032),
        (0.088, 0.078),
        (0.054, 0.118),
        (0.048, 0.132),
        (0.098, 0.168),
        (0.104, 0.174),
        (0.094, 0.176),
        (0.045, 0.132),
        (0.0, 0.095),
    ]
    pb.lathe("M_brass", sp_prof, (tx + 0.06, ty + 0.38, FLOOR), segs=22)

    # E. Hand-thrown terracotta drinking water jar (`ក្អមទឹក`) & coconut dipper (Image 4 fix!)
    add_khmer_water_jar_and_dipper(pb, -4.55, 11.96, FLOOR, scale=1.0, yaw=0.35)

    # F. Yay Mey's walking stick leaned naturally against the west wall beside her lacquer chest (NOT inside the net!)
    #    Chest is at Blender x -5.90..-5.43, y 13.09..13.54
    pb.cyl("M_hr_dark_teak", (-5.68, 13.72, FLOOR + 0.02), (-5.86, 13.66, FLOOR + 0.88), 0.012, 0.014, segs=10)
    pb.cyl("M_brass", (-5.68, 13.72, FLOOR), (-5.684, 13.718, FLOOR + 0.025), 0.0115, 0.0125, segs=10)
    # Curved crook handle at top
    crook_pts = [
        (-5.86, 13.66, FLOOR + 0.88),
        (-5.86, 13.66, FLOOR + 0.94),
        (-5.82, 13.65, FLOOR + 0.985),
        (-5.76, 13.64, FLOOR + 0.98),
        (-5.74, 13.64, FLOOR + 0.935),
    ]
    pb.tube("M_hr_dark_teak", crook_pts, 0.013, segs=10, cap=True)

    # G. Neatly rolled spare reed mat tucked along the north-west corner (clear of loom doorway y=16, x=-5.3..-4.4!)
    add_rolled_reed_mat(pb, -5.66, 15.32, FLOOR, length=0.92, radius=0.07, yaw=math.pi * 0.5)

    # H. Traditional weathered wooden sandals resting neatly beside the sleeping mat edge
    for sgn, dy in ((-1, -0.055), (1, 0.055)):
        sx_s, sy_s = -4.28, 13.45 + dy
        pb.box("M_house_teak", (0.21, 0.085, 0.016), (sx_s, sy_s, FLOOR + 0.016), rot=(0, 0, 0.14 * sgn), bevel=0.004)
        pb.box("M_house_teak", (0.045, 0.072, 0.012), (sx_s - 0.06, sy_s, FLOOR + 0.006), rot=(0, 0, 0.14 * sgn))
        pb.box("M_house_teak", (0.045, 0.072, 0.012), (sx_s + 0.06, sy_s, FLOOR + 0.006), rot=(0, 0, 0.14 * sgn))
        pb.torus("M_rk_rattan", (sx_s + 0.02, sy_s, FLOOR + 0.026), (1.0, 0.0, 0.0), 0.036, 0.008, n=12, m=5)

    pb.build(
        uv_scale_map={
            "M_hr_dark_teak": 1.6,
            "M_house_teak": 1.6,
            "M_reed_mat": 1.8,
            "M_clay": 2.2,
            "M_brass": 2.4,
            "M_red_lacquer": 2.0,
            "M_coconut": 3.0,
        },
        keep_uv_mats={"M_hp_cotton"},
    )
    # Clean collider for the bedside table (prevents walking through table while leaving full room open)
    make_collider_box(coll, "col_yaymey_bedside_table", tx - 0.30, tx + 0.30, ty - 0.23, ty + 0.23, FLOOR, FLOOR + th + 0.06, "teak")


# ------------------------------------------------------------------ 2. KHMER WEAVING LOOM (`ម៉ាស៊ីនត្បាញ`, Image 5)


def build_khmer_weaving_loom(coll):
    """Museum-grade traditional Cambodian wooden silk weaving loom (`កីត្បាញ` / `ម៉ាស៊ីនត្បាញ`)
    in Yay Mey's loom room at Blender cx=-3.95, cy=18.27 (Babylon x=3.95, z=-18.27)."""
    cx, cy = -3.95, 18.27
    L = 1.92  # along Y (front weaver end at y0, back warp beam at y1)
    W = 1.08  # along X
    H = 1.54  # main frame post height (tall castle arch at harness center)
    y0, y1 = cy - L * 0.5, cy + L * 0.5
    x0, x1 = cx - W * 0.5, cx + W * 0.5
    F = FLOOR
    wood = "M_hr_dark_teak"
    wood_light = "M_house_teak"
    bamboo = "M_rk_bamboo"
    iron = "M_hr_cast_iron"
    rope = "M_rk_rope"
    rattan = "M_rk_rattan"
    silk = "M_nr_silk"
    warp = "M_nr_warp"
    brass = "M_brass"

    pb = PartBatch("r4_khmer_loom", coll)

    # 1. Floor sleeper sills (`ជើងទម្រ`) & 4 heavy mortised hardwood main frame posts (`សសរកី`)
    for sx in (x0, x1):
        # Ground sleeper beam with beveled ends resting solidly on floorboards
        pb.box(wood, (0.095, L + 0.24, 0.055), (sx, cy, F + 0.0275), bevel=0.008)
        # Front & back vertical posts + taller center castle post supporting overhead rocker bar
        pb.box(wood, (0.072, 0.072, H - 0.05), (sx, y0, F + 0.055 + (H - 0.05) * 0.5), bevel=0.007)
        pb.box(wood, (0.072, 0.072, H - 0.16), (sx, y1, F + 0.055 + (H - 0.16) * 0.5), bevel=0.007)
        # Center castle upright post (signature Khmer loom tall A-post rising above top rail!)
        castle_y = cy + 0.08
        pb.box(wood, (0.074, 0.078, H + 0.22), (sx, castle_y, F + 0.055 + (H + 0.22) * 0.5), bevel=0.007)
        # Sculpted tapered finial cap atop castle post
        pb.cyl(wood, (sx, castle_y, F + H + 0.27), (sx, castle_y, F + H + 0.34), 0.038, 0.016, segs=8)
        # Top longitudinal side rail (resting across front, center, back posts) with mortise peg protrusions
        pb.box(wood, (0.058, L + 0.14, 0.068), (sx, cy, F + H - 0.14), bevel=0.006)
        # Mid longitudinal waist rail holding cloth/breast & warp beam bearings
        pb.box(wood, (0.052, L + 0.06, 0.062), (sx, cy, F + 0.78), bevel=0.005)
        # Lower side stretcher rail
        pb.box(wood, (0.048, L - 0.04, 0.050), (sx, cy, F + 0.24), bevel=0.004)
        # Diagonal hardwood corner braces for authentic rigid carpentry
        pb.beam(wood_light, (sx, y0 + 0.02, F + 0.26), (sx, y0 + 0.34, F + 0.76), 0.036, 0.036, bevel=0.003)
        pb.beam(wood_light, (sx, y1 - 0.02, F + 0.26), (sx, y1 - 0.34, F + 0.76), 0.036, 0.036, bevel=0.003)
        # Wooden pegged tenon dowels & iron corner strap plates
        for py in (y0, y1, castle_y):
            pb.box(iron, (0.080, 0.080, 0.026), (sx, py, F + 0.78))
            pb.cyl(wood_light, (sx - 0.048, py, F + 0.24), (sx + 0.048, py, F + 0.24), 0.009, segs=8)

    # Transverse crossbeams (front top, back top, overhead castle arch beam, back lower stretcher)
    castle_y = cy + 0.08
    castle_z = F + H + 0.22
    pb.box(wood, (W + 0.16, 0.065, 0.072), (cx, y0, F + H - 0.14), bevel=0.006)
    pb.box(wood, (W + 0.16, 0.065, 0.072), (cx, y1, F + H - 0.14), bevel=0.006)
    pb.box(wood, (W + 0.22, 0.076, 0.082), (cx, castle_y, castle_z), bevel=0.008)
    pb.box(wood, (W + 0.04, 0.052, 0.052), (cx, y1, F + 0.24), bevel=0.004)
    pb.box(wood, (W + 0.04, 0.052, 0.052), (cx, y0 + 0.18, F + 0.24), bevel=0.004)

    # 2. Back Warp Beam (`ស្នូកអំបោះបណ្តោយ`) + Wooden Ratchet Gear & Pawl (`ស្ពឺឈើ`) + Counterweight Stone
    zb = F + 0.80  # warp working plane height
    y_warp = y1 - 0.14
    z_warp = zb + 0.06
    # Heavy turned hardwood warp beam axle
    pb.cyl(wood_light, (x0 - 0.08, y_warp, z_warp), (x1 + 0.08, y_warp, z_warp), 0.036, segs=14)
    # Thick drum of wound golden-crimson warp silk yarn on the warp beam
    pb.cyl(silk, (x0 + 0.09, y_warp, z_warp), (x1 - 0.09, y_warp, z_warp), 0.078, segs=20)
    # Wooden end-flanges keeping warp yarn neatly wound
    for sx in (x0 + 0.085, x1 - 0.085):
        pb.cyl(wood, (sx - 0.012, y_warp, z_warp), (sx + 0.012, y_warp, z_warp), 0.105, segs=18)
    # Carved wooden ratchet gear wheel on the right outside end of warp beam + iron pawl catch
    gx = x1 + 0.065
    pb.cyl(wood, (gx - 0.014, y_warp, z_warp), (gx + 0.014, y_warp, z_warp), 0.082, segs=16)
    for k in range(12):
        ang = k * math.tau / 12
        tx_g = gx
        ty_g = y_warp + math.cos(ang) * 0.090
        tz_g = z_warp + math.sin(ang) * 0.090
        pb.box(wood_light, (0.024, 0.022, 0.022), (tx_g, ty_g, tz_g), rot=(ang, 0.0, 0.0))
    # Iron ratchet pawl dog hinged on right post
    pb.beam(iron, (x1 + 0.055, y_warp - 0.14, z_warp + 0.09), (gx, y_warp - 0.02, z_warp + 0.092), 0.016, 0.014)
    # Hanging tension rope & rough laterite counterweight stone behind warp beam (classic Khmer tension weight!)
    pb.tube(rope, [(x0 - 0.05, y_warp, z_warp), (x0 - 0.05, y_warp + 0.06, F + 0.34)], 0.008, segs=6)
    pb.box("M_neakta_laterite", (0.14, 0.13, 0.16), (x0 - 0.05, y_warp + 0.06, F + 0.25), rot=(0.08, -0.1, 0.3), bevel=0.03)

    # 3. Front Breast Beam (`ធ្នឹមមុខ`) + Lower Cloth Beam (`ស្នូកម้วนសំពត់`) + Woven Hol Silk (`សំពត់ហូល`)
    y_breast = y0 + 0.10
    y_cloth = y0 + 0.24
    z_cloth = F + 0.56
    # Smooth polished hardwood breast beam (rounded top where woven silk turns down)
    pb.cyl(wood_light, (x0 - 0.04, y_breast, zb), (x1 + 0.04, y_breast, zb), 0.034, segs=14)
    # Lower cloth beam wound thickly with finished Khmer Hol ikat silk
    pb.cyl(wood, (x0 - 0.06, y_cloth, z_cloth), (x1 + 0.06, y_cloth, z_cloth), 0.032, segs=12)
    pb.cyl(silk, (x0 + 0.10, y_cloth, z_cloth), (x1 - 0.10, y_cloth, z_cloth), 0.082, segs=22)
    # Ratchet pin bar at right side of cloth beam
    pb.cyl(wood_light, (x1 + 0.05, y_cloth, z_cloth - 0.02), (x1 + 0.05, y_cloth + 0.18, z_cloth + 0.06), 0.014, segs=8)

    # Woven Hol Silk Web stretching from fell line -> over breast beam -> down onto cloth beam!
    fell_y = y0 + 0.58
    cloth_x0, cloth_x1 = x0 + 0.11, x1 - 0.11
    cloth_w = cloth_x1 - cloth_x0

    def cloth_top_fn(u, v):
        x = cloth_x0 + cloth_w * u
        y = y_breast + (fell_y - y_breast) * v
        # Gentle organic cloth tension sag
        sag = -0.004 * math.sin(u * math.pi) * math.sin(v * math.pi)
        return (x, y, zb + 0.034 + sag)

    pb.grid(silk, cloth_top_fn, 14, 12, uv_fn=lambda u, v: (u, v * 0.85), double_sided=True)

    # Vertical cloth wrap descending from breast beam down to lower cloth beam
    def cloth_drop_fn(u, v):
        x = cloth_x0 + cloth_w * u
        y = y_breast - 0.032 * math.sin(v * math.pi * 0.5) + (y_cloth - y_breast) * v
        z = (zb + 0.034) * (1.0 - v) + (z_cloth + 0.075) * v
        return (x, y, z)

    pb.grid(silk, cloth_drop_fn, 12, 8, uv_fn=lambda u, v: (u, v * 0.45), double_sided=True)

    # Bamboo Temple Stretcher (`ឈើទាញសំពត់`) clamped across the woven silk just ahead of the fell line
    pb.cyl(bamboo, (cloth_x0 - 0.01, fell_y - 0.11, zb + 0.044), (cloth_x1 + 0.01, fell_y - 0.11, zb + 0.044), 0.0085, segs=8)
    for sx in (cloth_x0 + 0.005, cloth_x1 - 0.005):
        pb.box(brass, (0.024, 0.028, 0.014), (sx, fell_y - 0.11, zb + 0.042))

    # 4. Two Polished Bamboo Lease Rods (`ឈើខ្នាយ`) near the back beam
    for k, yl in enumerate((y_warp - 0.22, y_warp - 0.34)):
        pb.cyl(bamboo, (x0 + 0.05, yl, zb + 0.068 + k * 0.012), (x1 - 0.05, yl, zb + 0.068 + k * 0.012), 0.010, segs=8)

    # 5. Overhead Pulley Rockers (`ដងយោល`) & Dual Heald Harnesses (`ស៊ុមភ្នែកកី`) + 44 Heddle Cords
    y_h1, y_h2 = castle_y - 0.06, castle_y + 0.08
    shed_h = 0.055  # open weaving shed separation (harness 1 UP, harness 2 DOWN!)
    harness_z = [zb + 0.035 + shed_h, zb + 0.035 - shed_h]

    # Twin carved wooden overhead rocker arms (`ដងយោល`) pivoting under the castle crossbeam
    for rx in (cx - 0.26, cx + 0.26):
        # Bracket hanger from castle beam
        pb.box(wood, (0.028, 0.036, 0.12), (rx, castle_y, castle_z - 0.08), bevel=0.003)
        # Tilted wooden rocker beam (tilted so front harness is lifted & rear harness lowered!)
        pb.beam(wood_light, (rx, y_h1 - 0.02, castle_z - 0.11), (rx, y_h2 + 0.02, castle_z - 0.17), 0.028, 0.024, bevel=0.003)
        pb.cyl(iron, (rx - 0.022, castle_y, castle_z - 0.14), (rx + 0.022, castle_y, castle_z - 0.14), 0.006, segs=6)
        # Vertical braided suspension cords connecting rocker tips to upper harness shafts
        pb.tube(rope, [(rx, y_h1, castle_z - 0.115), (rx, y_h1, harness_z[0] + 0.16)], 0.0045, segs=5)
        pb.tube(rope, [(rx, y_h2, castle_z - 0.165), (rx, y_h2, harness_z[1] + 0.16)], 0.0045, segs=5)

    # Two heald harness frames (`ស៊ុមភ្នែកកី`) — upper & lower hardwood laths + 22 fine heddle cords each!
    for hi, (yh, zh) in enumerate(((y_h1, harness_z[0]), (y_h2, harness_z[1]))):
        # Top & bottom wooden heddle shafts
        pb.box(bamboo, (cloth_w + 0.10, 0.018, 0.024), (cx, yh, zh + 0.16), bevel=0.002)
        pb.box(bamboo, (cloth_w + 0.10, 0.018, 0.024), (cx, yh, zh - 0.16), bevel=0.002)
        # 22 individual vertical cotton heddle cords spanning top shaft to bottom shaft
        for n in range(22):
            hx = cloth_x0 + 0.01 + (cloth_w - 0.02) * (n / 21.0)
            pb.cyl(rope, (hx, yh, zh - 0.15), (hx, yh, zh + 0.15), 0.0022, segs=4, cap=False)

    # 6. Suspended Swinging Batten (`ដងរូប` / `ខ្នងបាត់`) & Fine Split-Bamboo Reed (`ធ្មេញកី`)
    y_batten = fell_y + 0.16
    y_piv = y_batten + 0.12
    z_piv = F + H - 0.11
    # Notched wooden pivot saddles atop left/right top rails
    for sx in (x0, x1):
        pb.box(wood_light, (0.046, 0.24, 0.036), (sx, y_piv, z_piv + 0.018), bevel=0.004)
    # Overhead batten pivot bar spanning top rails
    pb.cyl(wood_light, (x0 - 0.06, y_piv, z_piv + 0.042), (x1 + 0.06, y_piv, z_piv + 0.042), 0.018, segs=10)
    # Two gracefully angled hanging wooden batten swords (`ដៃរូប`)
    for sx in (x0 + 0.065, x1 - 0.065):
        pb.beam(wood_light, (sx, y_batten, zb - 0.065), (sx, y_piv, z_piv + 0.042), 0.026, 0.044, bevel=0.004)
    # Heavy sculpted lower batten beam with wide shuttle race ledge (`ធ្នឹមក្រោម / រានទូក`)
    pb.box(wood, (W - 0.06, 0.095, 0.056), (cx, y_batten - 0.015, zb - 0.045), bevel=0.006)
    # Top batten reed cap (`ធ្នឹមលើ`) grasped by the weaver's hand
    pb.box(wood, (W - 0.06, 0.046, 0.048), (cx, y_batten, zb + 0.145), bevel=0.006)
    # 52 individual fine split-bamboo reed comb teeth (`ធ្មេញកី`) inside the batten!
    for r_i in range(52):
        rx = cloth_x0 - 0.01 + (cloth_w + 0.02) * (r_i / 51.0)
        pb.box(bamboo, (0.0032, 0.012, 0.165), (rx, y_batten + 0.008, zb + 0.050))
    # End wooden reed cheeks
    for sx in (cloth_x0 - 0.025, cloth_x1 + 0.025):
        pb.box(wood_light, (0.018, 0.028, 0.165), (sx, y_batten + 0.008, zb + 0.050))

    # 7. Real 3D Tensioned Warp Threads forming the Authentic Open Weaving Shed!
    #    40 fine threads alternating between upper harness (raised) and lower harness (depressed)
    for ti in range(40):
        tx_w = cloth_x0 + 0.008 + (cloth_w - 0.016) * (ti / 39.0)
        is_up = ti % 2 == 0
        z_shed = harness_z[0] if is_up else harness_z[1]
        y_h = y_h1 if is_up else y_h2
        pts = [
            (tx_w, fell_y, zb + 0.034),
            (tx_w, y_batten + 0.008, zb + 0.034 + (0.016 if is_up else -0.016)),
            (tx_w, y_h, z_shed),
            (tx_w, y_warp - 0.28, zb + 0.072),
            (tx_w, y_warp, z_warp + 0.076),
        ]
        pb.tube(warp if ti % 3 != 0 else silk, pts, 0.0022, segs=4)

    # 8. Two Carved Hardwood Boat Shuttles (`ទូកត្បាញ`) with Wound Silk Quills!
    def add_shuttle(sx_c, sy_c, sz_c, yaw=0.0):
        # Tapered canoe-shaped shuttle body built via 5-station loft / scaled boxes
        cos_y, sin_y = math.cos(yaw), math.sin(yaw)

        def sh_pt(lx, ly, lz):
            return (sx_c + cos_y * lx - sin_y * ly, sy_c + sin_y * lx + cos_y * ly, sz_c + lz)

        pb.box(wood, (0.20, 0.038, 0.026), sh_pt(0, 0, 0.013), rot=(0, 0, yaw), bevel=0.007)
        for end_s in (-1.0, 1.0):
            pb.cyl(wood, sh_pt(end_s * 0.095, 0, 0.013), sh_pt(end_s * 0.165, 0, 0.015), 0.016, 0.003, segs=8)
            # Brass nose tips
            pb.cyl(brass, sh_pt(end_s * 0.150, 0, 0.015), sh_pt(end_s * 0.168, 0, 0.015), 0.0055, 0.002, segs=6)
        # Wound crimson-gold silk bobbin quill seated in the shuttle center
        pb.cyl(silk, sh_pt(-0.055, 0, 0.022), sh_pt(0.055, 0, 0.022), 0.011, 0.011, segs=10)
        pb.cyl(bamboo, sh_pt(-0.072, 0, 0.022), sh_pt(0.072, 0, 0.022), 0.0035, 0.0035, segs=6)

    # Active shuttle resting right on the batten's shuttle race ledge!
    add_shuttle(cx - 0.18, y_batten - 0.038, zb - 0.017, yaw=0.04)
    # Spare shuttle resting on the weaver's bench!
    add_shuttle(cx + 0.34, y0 - 0.34, F + 0.48, yaw=0.28)

    # 9. Foot Treadles (`ឈ្នាន់កី`) hinged on a rear floor dowel & tied directly to harness bottom bars!
    treadle_hinge_y = y1 - 0.24
    pb.cyl(wood_light, (cx - 0.28, treadle_hinge_y, F + 0.045), (cx + 0.28, treadle_hinge_y, F + 0.045), 0.014, segs=8)
    for ti, (tx_t, front_z, yh, zh) in enumerate((
        (cx - 0.14, F + 0.048, y_h1, harness_z[0]),  # left pedal depressed -> pulls harness 1!
        (cx + 0.14, F + 0.145, y_h2, harness_z[1]),  # right pedal raised
    )):
        p_back = (tx_t, treadle_hinge_y, F + 0.045)
        p_front = (tx_t, y0 + 0.08, front_z)
        pb.beam(wood_light, p_back, p_front, 0.078, 0.028, bevel=0.004)
        # Vertical braided treadle lamm cord tying pedal straight up to the harness bottom shaft
        frac = (yh - treadle_hinge_y) / (y0 + 0.08 - treadle_hinge_y)
        tz_at_h = F + 0.045 + (front_z - (F + 0.045)) * frac
        pb.tube(rope, [(tx_t, yh, tz_at_h + 0.014), (tx_t, yh, zh - 0.16)], 0.0045, segs=5)
        # Footrest wooden cleat on front tip of treadle
        pb.box(wood, (0.085, 0.045, 0.016), (tx_t, y0 + 0.12, front_z + 0.018), bevel=0.003)

    # 10. Built-in Weaver's Bench (`កៅអីអង្គុយត្បាញ`) at front end (`y0 - 0.34`)
    by_b = y0 - 0.34
    bh = 0.46
    # Thick polished chamfered hardwood seat plank
    pb.box(wood_light, (W + 0.04, 0.30, 0.042), (cx, by_b, F + bh), bevel=0.007)
    # Sturdy splayed A-frame trestle legs & lower stretcher bar
    for sx in (cx - 0.42, cx + 0.42):
        pb.beam(wood, (sx, by_b - 0.13, F), (sx, by_b - 0.08, F + bh - 0.02), 0.042, 0.042, bevel=0.004)
        pb.beam(wood, (sx, by_b + 0.13, F), (sx, by_b + 0.08, F + bh - 0.02), 0.042, 0.042, bevel=0.004)
        pb.box(wood, (0.040, 0.24, 0.036), (sx, by_b, F + 0.16), bevel=0.003)
    pb.box(wood, (0.86, 0.042, 0.038), (cx, by_b, F + 0.16), bevel=0.003)

    # 11. Companion Traditional Cambodian Bamboo Silk-Winding Wheel (`រហាត់រវៃអំបោះ`) beside the loom!
    #     Placed cleanly at Blender x = -4.95, y = 18.20 (clear of loom x0=-4.49 and west wall stool at x=-5.45!)
    wx, wy = -4.92, 18.38
    # Heavy cross-timber base frame on floor
    pb.box(wood, (0.48, 0.10, 0.045), (wx, wy, F + 0.0225), rot=(0, 0, 0.18), bevel=0.004)
    pb.box(wood, (0.10, 0.34, 0.045), (wx - 0.14, wy - 0.03, F + 0.0225), rot=(0, 0, 0.18), bevel=0.004)
    # Twin upright stanchions holding the spoked bamboo flywheel
    for dy_s in (-0.065, 0.065):
        pb.box(wood_light, (0.032, 0.024, 0.36), (wx - 0.14, wy - 0.03 + dy_s, F + 0.20), bevel=0.003)
    # Hand-cranked wooden axle & 6-spoke split-bamboo flywheel (`កង់រហាត់`)
    wheel_c = (wx - 0.14, wy - 0.03, F + 0.33)
    pb.cyl(wood, (wheel_c[0], wheel_c[1] - 0.09, wheel_c[2]), (wheel_c[0], wheel_c[1] + 0.12, wheel_c[2]), 0.011, segs=8)
    # Crank handle
    pb.beam(wood_light, (wheel_c[0], wheel_c[1] + 0.11, wheel_c[2]), (wheel_c[0] + 0.09, wheel_c[1] + 0.11, wheel_c[2] + 0.04), 0.014, 0.014)
    pb.cyl(wood, (wheel_c[0] + 0.09, wheel_c[1] + 0.11, wheel_c[2] + 0.04), (wheel_c[0] + 0.09, wheel_c[1] + 0.19, wheel_c[2] + 0.04), 0.009, segs=8)
    # Bamboo flywheel rims & 6 crossed spokes
    pb.torus(bamboo, wheel_c, (0.0, 1.0, 0.0), 0.20, 0.009, n=24, m=6)
    pb.torus(bamboo, (wheel_c[0], wheel_c[1] - 0.025, wheel_c[2]), (0.0, 1.0, 0.0), 0.20, 0.008, n=24, m=6)
    for k in range(6):
        a = k * math.tau / 6
        p_out = (wheel_c[0] + math.cos(a) * 0.20, wheel_c[1], wheel_c[2] + math.sin(a) * 0.20)
        pb.cyl(bamboo, wheel_c, p_out, 0.005, segs=6)
    # Spindle upright & bamboo bobbin quill driven by cotton belt cord
    sp_c = (wx + 0.17, wy + 0.02, F + 0.22)
    pb.box(wood_light, (0.032, 0.042, 0.22), (wx + 0.17, wy + 0.02, F + 0.13), bevel=0.003)
    pb.cyl(silk, (sp_c[0], sp_c[1] - 0.045, sp_c[2]), (sp_c[0], sp_c[1] + 0.045, sp_c[2]), 0.018, segs=12)
    # Drive cord loop from flywheel to spindle
    pb.tube(rope, [(wheel_c[0], wheel_c[1] - 0.01, wheel_c[2] + 0.19), (sp_c[0], sp_c[1], sp_c[2] + 0.018)], 0.0028, segs=4)
    pb.tube(rope, [(wheel_c[0], wheel_c[1] - 0.01, wheel_c[2] - 0.19), (sp_c[0], sp_c[1], sp_c[2] - 0.018)], 0.0028, segs=4)

    # 12. Neatly coiled silk skeins seated INSIDE existing `loom_basket` (Blender x=-4.75, y=17.22)
    for k, (dx_s, dy_s, dz_s, rot_z) in enumerate((
        (-0.06, -0.04, 0.055, 0.2),
        (0.05, 0.03, 0.065, -0.5),
        (-0.01, 0.06, 0.085, 0.8),
        (0.04, -0.05, 0.080, 1.3),
    )):
        pb.torus(silk, (-4.75 + dx_s, 17.22 + dy_s, F + dz_s), (math.cos(rot_z) * 0.2, math.sin(rot_z) * 0.2, 1.0), 0.048, 0.016, n=14, m=7)

    pb.build(
        uv_scale_map={
            wood: 1.5,
            wood_light: 1.6,
            bamboo: 2.2,
            rope: 3.0,
            rattan: 3.0,
            brass: 2.5,
        },
        keep_uv_mats={silk},
    )
    # Clean bounding collider around the loom frame so player walks smoothly around it without snagging
    make_collider_box(coll, "col_khmer_loom", x0 - 0.06, x1 + 0.06, y0 - 0.50, y1 + 0.06, F, F + H, "teak")


# ------------------------------------------------------------------ 3. HIDDEN ROOF ROOM (ATTIC) & STAIR (Image 2)


def build_attic_and_stair(coll):
    """Upgrades the hidden roof room (attic) for 100% free walking, photorealistic interior,
    and heavy Cambodian hardwood loft stair + hatch curb."""
    pb = PartBatch("r4_attic", coll)
    hx0, hx1, hy0, hy1 = HATCH  # (-5.65, -4.95, 19.3, 20.0)

    # A. FULL CONTINUOUS WEATHERED HARDWOOD PLANK FLOOR across the entire front attic!
    #    Covers Blender x: -5.85..5.85, y: 11.65..21.85 with clean cutout ONLY at HATCH!
    plank_w = 0.22
    plank_thick = 0.025
    y_cur = 11.65
    idx = 0
    while y_cur < 21.82:
        y_next = min(21.85, y_cur + plank_w)
        yc = (y_cur + y_next) * 0.5
        pw = (y_next - y_cur) - 0.004  # crisp 4mm dark plank seam!
        in_hatch_y = y_next > hy0 - 0.02 and y_cur < hy1 + 0.02
        if not in_hatch_y:
            # Split into 3 realistic staggered plank lengths across the 11.7m span
            splits = [-5.85, -1.9 + ((idx % 3) - 1) * 0.45, 2.0 + (((idx + 1) % 3) - 1) * 0.45, 5.85]
            for s in range(3):
                sx0, sx1 = splits[s], splits[s + 1]
                pb.box(
                    "M_sh_attic_planks",
                    (sx1 - sx0 - 0.003, pw, plank_thick),
                    ((sx0 + sx1) * 0.5, yc, JZ + plank_thick * 0.5),
                )
        else:
            # Left of hatch (-5.85 .. hx0 - 0.04) and right of hatch (hx1 + 0.04 .. 5.85)
            if hx0 - 0.04 > -5.85:
                pb.box("M_sh_attic_planks", (hx0 - 0.04 - (-5.85), pw, plank_thick), ((-5.85 + hx0 - 0.04) * 0.5, yc, JZ + plank_thick * 0.5))
            pb.box("M_sh_attic_planks", (5.85 - (hx1 + 0.04), pw, plank_thick), ((hx1 + 0.04 + 5.85) * 0.5, yc, JZ + plank_thick * 0.5))
        y_cur = y_next
        idx += 1

    # B. 4 SEAMLESS SOLID FLOOR COLLIDERS framing the hatch cutout -> 100% free walking EVERYWHERE!
    #    Hatch opening: x [-5.65..-4.95], y [19.30..20.00]
    make_collider_box(coll, "col_attic_floor_0", -5.85, 5.85, 11.65, hy0, ZW, ATTIC_Z + 0.005, "teak")
    make_collider_box(coll, "col_attic_floor_1", -5.85, 5.85, hy1, 21.85, ZW, ATTIC_Z + 0.005, "teak")
    make_collider_box(coll, "col_attic_floor_2", -5.85, hx0, hy0, hy1, ZW, ATTIC_Z + 0.005, "teak")
    make_collider_box(coll, "col_attic_floor_3", hx1, 5.85, hy0, hy1, ZW, ATTIC_Z + 0.005, "teak")

    # C. 4 CLEAN BOUNDARY COLLIDERS keeping player inside gable walls & sloped roof eaves
    #    (Roof ridge is at y=16.0 z=10.6; slope is 0.90 -> at y=20.25 clearance=1.55m, y=12.10 clearance=1.70m;
    #     leaving hatch y=19.3..20.0 100% unobstructed!)
    make_collider_box(coll, "col_attic_bound_w", -5.96, -5.82, 11.6, 21.9, ATTIC_Z, 10.6, "teak")
    make_collider_box(coll, "col_attic_bound_e", 5.82, 5.96, 11.6, 21.9, ATTIC_Z, 10.6, "teak")
    make_collider_box(coll, "col_attic_bound_s", -5.9, 5.9, 11.85, 12.10, ATTIC_Z, 8.2, "teak")
    make_collider_box(coll, "col_attic_bound_n", -5.9, 5.9, 20.18, 20.42, ATTIC_Z, 8.2, "teak")

    # D. EXPOSED STRUCTURAL TIMBER KING-POST ROOF TRUSSES & COLLAR TIE BEAMS (high overhead z=7.5..10.4!)
    for tx in (-3.0, 0.0, 3.0):
        # High collar tie beam at z=7.65 (2.38m headroom!) spanning between north & south rafters
        pb.beam("M_ep1_colonial_trim.001", (tx, 12.85, 7.65), (tx, 19.15, 7.65), 0.11, 0.14, bevel=0.008)
        # Vertical king post rising from collar tie to ridge beam
        pb.beam("M_ep1_colonial_trim.001", (tx, 16.0, 7.65), (tx, 16.0, 10.45), 0.11, 0.11, bevel=0.008)
        # Twin angled raking struts supporting the roof rafters
        pb.beam("M_ep1_colonial_trim.001", (tx, 16.0, 7.80), (tx, 14.25, 9.10), 0.085, 0.085, bevel=0.006)
        pb.beam("M_ep1_colonial_trim.001", (tx, 16.0, 7.80), (tx, 17.75, 9.10), 0.085, 0.085, bevel=0.006)
        # Forged iron tie-strap at the king-post foot
        pb.box("M_hr_cast_iron", (0.125, 0.135, 0.18), (tx, 16.0, 7.68))

    # Low wooden knee-wall storage curbs along the south & north eaves for authentic carpentry finish
    pb.box("M_ep1_colonial_trim.001", (11.6, 0.09, 0.12), (0.0, 12.05, ATTIC_Z + 0.06), bevel=0.005)
    pb.box("M_ep1_colonial_trim.001", (9.8, 0.09, 0.12), (0.9, 20.25, ATTIC_Z + 0.06), bevel=0.005)

    # E. REBUILT HEAVY CAMBODIAN HARDWOOD LOFT STAIR (`attic_ladder`) + 3-SIDED HATCH SAFETY CURB
    #    Foot in loom room: Blender x=-5.30, y=20.55, z=2.50 -> Top at hatch center: x=-5.30, y=19.65, z=5.265
    add_flat_tread_ladder(
        pb,
        foot=(-5.30, 20.58, FLOOR),
        top=(-5.30, 19.65, ATTIC_Z + 0.02),
        width=0.48,
        tread_step=0.25,
        handrail_side=-1,  # handrail on east/inner side away from west wall!
        mat_wood="M_hr_dark_teak",
        mat_tread="M_house_teak",
        mat_iron="M_hr_cast_iron",
    )
    # Attic hatch timber curb & protective grab-rail on the 3 non-exit sides (west, north, east; south y=19.30 wide open!)
    # Corner newel posts rising 0.85m above attic floor around the hatch
    for px, py in ((hx0 - 0.04, hy0 - 0.04), (hx1 + 0.04, hy0 - 0.04), (hx0 - 0.04, hy1 + 0.04), (hx1 + 0.04, hy1 + 0.04)):
        pb.box("M_hr_dark_teak", (0.065, 0.065, 0.86), (px, py, ATTIC_Z + 0.43), bevel=0.005)
        pb.box("M_house_teak", (0.082, 0.082, 0.028), (px, py, ATTIC_Z + 0.87), bevel=0.004)
    # Protective top & mid rails on West (x=hx0), North (y=hy1), and East (x=hx1) sides of hatch
    for rz in (ATTIC_Z + 0.44, ATTIC_Z + 0.82):
        pb.box("M_house_teak", (0.042, hy1 - hy0 + 0.12, 0.042), (hx0 - 0.04, (hy0 + hy1) * 0.5, rz), bevel=0.004)
        pb.box("M_house_teak", (0.042, hy1 - hy0 + 0.12, 0.042), (hx1 + 0.04, (hy0 + hy1) * 0.5, rz), bevel=0.004)
        pb.box("M_house_teak", (hx1 - hx0 + 0.12, 0.042, 0.042), ((hx0 + hx1) * 0.5, hy1 + 0.04, rz), bevel=0.004)
    # Forged iron hinges on the open hatch lid resting east of the hatch
    for hy_h in (hy0 + 0.16, hy1 - 0.16):
        pb.box("M_hr_cast_iron", (0.12, 0.032, 0.012), (hx1 + 0.06, hy_h, ATTIC_Z + 0.012))

    # F. PHOTOREALISTIC ATTIC DRESSMAKER'S FORM (Replaces blue-grey cartoon cone `attic_form_*`!)
    #    Placed cleanly off-center toward the east-north area (Blender x=2.05, y=17.45) leaving central aisle wide open!
    fx, fy = 2.05, 17.45
    # Turned antique dark-teak tripod base with carved splayed claw legs & central pedestal column
    pb.cyl("M_hr_dark_teak", (fx, fy, ATTIC_Z + 0.10), (fx, fy, ATTIC_Z + 1.02), 0.026, 0.020, segs=14)
    pb.lathe(
        "M_hr_dark_teak",
        [(0, 0), (0.055, 0), (0.065, 0.035), (0.048, 0.07), (0.032, 0.11), (0.026, 0.14)],
        (fx, fy, ATTIC_Z + 0.06),
        segs=16,
    )
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        p_top = (fx + 0.035 * math.cos(a), fy + 0.035 * math.sin(a), ATTIC_Z + 0.14)
        p_mid = (fx + 0.16 * math.cos(a), fy + 0.16 * math.sin(a), ATTIC_Z + 0.065)
        p_bot = (fx + 0.26 * math.cos(a), fy + 0.26 * math.sin(a), ATTIC_Z + 0.014)
        pb.tube("M_hr_dark_teak", [p_top, p_mid, p_bot], 0.016, segs=8, cap=True)
    # Turned wooden neck finial peaking beneath the dust sheet
    pb.lathe(
        "M_hr_dark_teak",
        [(0, 0), (0.038, 0), (0.042, 0.02), (0.022, 0.05), (0.032, 0.075), (0.018, 0.10), (0, 0.115)],
        (fx, fy, ATTIC_Z + 1.54),
        segs=14,
    )
    # Softly sculpted dusty-linen dust sheet draped organically over the shoulders & waist to mid-calf
    # (revealing the dark teak tripod legs underneath — infinitely more realistic than a blue cone!)
    def drape_fn(u, v):
        ang = u * math.tau
        # Smooth organic hourglass-to-bell skirt silhouette with realistic cloth pleat folds
        if v < 0.16:
            t = v / 0.16
            r_base = 0.042 + 0.145 * math.sin(t * math.pi * 0.5)
            ex = 0.72
            z = ATTIC_Z + 1.54 - 0.12 * t
        else:
            t = (v - 0.16) / 0.84
            # Slight inward waist cinch then soft gravity flare with hanging fabric folds
            r_base = 0.187 - 0.015 * math.sin(t * math.pi) + 0.115 * (t ** 1.2)
            ex = 0.72 + 0.28 * t
            z = ATTIC_Z + 1.42 - 1.18 * t
        fold = (
            (0.022 * math.sin(ang * 5.0 + 0.4) + 0.014 * math.sin(ang * 9.0 - 1.1) + 0.008 * math.cos(ang * 13.0 + v * 3.0))
            * (v ** 1.15)
        )
        # Uneven hem scallop at the bottom edge of the draped dust cloth
        hem_drop = 0.035 * math.sin(ang * 4.0 + 0.7) * (v ** 3.0)
        r = max(0.02, r_base + fold)
        return (fx + r * math.cos(ang) * ex, fy + r * math.sin(ang), z + hem_drop)

    pb.grid("M_nr_linen", drape_fn, 44, 22, uv_fn=lambda u, v: (u * 2.2, v * 1.8), wrap_u=True, double_sided=True)

    # G. ANTIQUE CAMPHORWOOD HEIRLOOM TRUNK (`ហិបឈើ`) & DRAPED SILK SHAWL along north-west eave
    kx, ky = -0.85, 18.85
    pb.box("M_hr_dark_teak", (0.94, 0.52, 0.44), (kx, ky, ATTIC_Z + 0.24), rot=(0, 0, -0.06), bevel=0.010)
    # Domed lid with iron reinforcing ribs & brass lock plate
    pb.box("M_house_teak", (0.96, 0.54, 0.08), (kx, ky, ATTIC_Z + 0.49), rot=(0, 0, -0.06), bevel=0.014)
    for dx_b in (-0.36, 0.0, 0.36):
        pb.box("M_hr_cast_iron", (0.032, 0.555, 0.50), (kx + dx_b, ky + dx_b * (-0.06), ATTIC_Z + 0.28), rot=(0, 0, -0.06))
    pb.box("M_brass", (0.09, 0.018, 0.10), (kx + 0.01, ky - 0.275, ATTIC_Z + 0.43), rot=(0, 0, -0.06))
    for lx in (-0.42, 0.42):
        for ly in (-0.21, 0.21):
            pb.box("M_hr_dark_teak", (0.055, 0.055, 0.04), (kx + lx, ky + ly, ATTIC_Z + 0.02))
    # Folded antique Hol silk shawl resting naturally atop the left end of the trunk
    add_folded_cotton_quilt(pb, kx - 0.24, ky, ATTIC_Z + 0.53, sx=0.38, sy=0.34, yaw=0.22, mat="M_nr_silk")

    # H. DETAILED SPIRAL-ROLLED REED MATS leaning neatly along south eave (replaces 20-tri `attic_mat_roll_0..3`)
    for k in range(4):
        mx = -3.35 + 0.19 * k
        add_rolled_reed_mat(pb, mx, 12.65, ATTIC_Z, length=0.96, radius=0.070, yaw=math.pi * 0.5 + (k - 1.5) * 0.05)

    # I. EXTRA ATMOSPHERIC ATTIC DETAILS along eaves (zero obstruction to central walkway!)
    #    1) Hand-thrown antique terracotta jar & coiled hemp rope near north-east eave
    add_khmer_water_jar_and_dipper(pb, 4.15, 18.65, ATTIC_Z, scale=1.18, yaw=2.2)
    for k in range(4):
        pb.torus("M_rk_rope", (3.55, 18.75, ATTIC_Z + 0.018 + k * 0.024), (0, 0, 1), 0.17 - k * 0.008, 0.013, n=18, m=6)
    #    2) Wooden storage crate & antique framed family canvas leaning against north rafters
    pb.box("M_rk_boards", (0.64, 0.44, 0.38), (0.85, 19.05, ATTIC_Z + 0.19), rot=(0, 0, 0.14), bevel=0.006)
    pb.box("M_hr_dark_teak", (0.48, 0.036, 0.62), (0.82, 19.42, ATTIC_Z + 0.30), rot=(-0.22, 0, 0.08), bevel=0.005)
    pb.box("M_nr_linen", (0.40, 0.015, 0.54), (0.82, 19.40, ATTIC_Z + 0.30), rot=(-0.22, 0, 0.08))
    #    3) Forged iron lantern hook hanging from the west-center rafter right above `Lantern_01.013` (Blender x=-4.95, y=15.60)
    pb.cyl("M_hr_cast_iron", (-4.95, 15.60, 7.65), (-4.95, 15.60, 5.56), 0.005, segs=6)

    pb.build(
        uv_scale_map={
            "M_sh_attic_planks": 1.4,
            "M_ep1_colonial_trim.001": 1.4,
            "M_hr_dark_teak": 1.6,
            "M_house_teak": 1.6,
            "M_rk_boards": 1.5,
            "M_reed_mat": 1.8,
            "M_clay": 2.0,
        },
        keep_uv_mats={"M_nr_linen", "M_nr_silk"},
    )
    # Keep trunk & dress form solid so player walks cleanly around them
    make_collider_box(coll, "col_attic_trunk", kx - 0.50, kx + 0.50, ky - 0.30, ky + 0.30, ATTIC_Z, ATTIC_Z + 0.56, "teak")


# ------------------------------------------------------------------ 4. ALL OTHER VILLAGE HOUSES (Image 1)


def build_other_houses_upgrades(coll, gnd):
    """Upgrades exterior and interior of ALL other houses near the main house
    (`fs_servants`, `fs_kitchen`, `fs_barn`, `fs_toolshed`, `wy_byre`, `wy_granary`),
    fixing all floating rope mats & sparse interiors with authentic, realistic Khmer detail.
    Uses one PartBatch per building so spatial batching & frustum culling stay tight."""
    wood = "M_rk_hewn"
    boards = "M_rk_boards"
    planks = "M_rk_planks"
    bamboo = "M_rk_bamboo"
    rattan = "M_rk_rattan"
    rope = "M_rk_rope"
    iron = "M_hr_cast_iron"
    thatch = "M_rk_thatch"
    clay = "M_clay"
    out_uv_map = {
        wood: 1.4,
        boards: 1.5,
        planks: 1.5,
        bamboo: 2.0,
        thatch: 1.6,
        rattan: 2.8,
        rope: 2.8,
        clay: 2.2,
        "M_reed_mat": 1.8,
        "M_rk_bark": 1.6,
    }

    def add_gable_finials(pb, cx, y_pos, ridge_z, dir_y=1.0, span=0.45):
        """Crossed traditional Cambodian timber gable finials (`ជ្រួយដំបូល`) at thatch ridge ends."""
        for sgn in (-1.0, 1.0):
            p0 = (cx - sgn * span * 0.65, y_pos, ridge_z - span * 0.60)
            p1 = (cx + sgn * span * 0.45, y_pos + dir_y * 0.04, ridge_z + span * 0.42)
            pb.beam(wood, p0, p1, 0.042, 0.056, bevel=0.004)
        pb.torus(rattan, (cx, y_pos, ridge_z + 0.02), (0, 1, 0), 0.055, 0.008, n=12, m=5)

    def add_propped_shutter(pb, x, y, z_top, width, height, normal_xy, open_angle=0.85):
        """Weathered woven-bamboo window shutter propped open on a slender bamboo stay stick."""
        nx, ny = normal_xy
        tx, ty = -ny, nx
        # Shutter panel hinged at top (`z_top`), swung outward by `open_angle`
        top_c = Vector((x + nx * 0.03, y + ny * 0.03, z_top))
        bot_c = Vector((x + nx * (0.03 + math.sin(open_angle) * height), y + ny * (0.03 + math.sin(open_angle) * height), z_top - math.cos(open_angle) * height))
        tang = Vector((tx, ty, 0.0))
        hw = width * 0.5
        # Frame rails & stiles
        pb.beam(wood, top_c - tang * hw, top_c + tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood, bot_c - tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood, top_c - tang * hw, bot_c - tang * hw, 0.032, 0.036, bevel=0.003)
        pb.beam(wood, top_c + tang * hw, bot_c + tang * hw, 0.032, 0.036, bevel=0.003)
        # Horizontal woven bamboo slats filling the shutter
        for k in range(1, 6):
            f = k / 6.0
            p = top_c * (1.0 - f) + bot_c * f
            pb.beam(bamboo, p - tang * (hw - 0.02), p + tang * (hw - 0.02), 0.018, 0.085)
        # Slender bamboo prop-stick (`ឈើទល់បង្អួច`) from window sill up to shutter lower edge!
        sill = Vector((x + nx * 0.03, y + ny * 0.03, z_top - height))
        pb.cyl(bamboo, sill + tang * (hw * 0.55), bot_c + tang * (hw * 0.55), 0.011, 0.010, segs=7)

    # =========================================================================
    # 4A. SERVANTS' HUT (`fs_servants`: Blender x=-41..-36, y=35.5..39.5, F=1.20) — IMAGE 1!
    #     Puzzle props inside: well_hook at (-37.4, 36.6), torn_crate at (-38.2, 37.2) -> KEEP CLEAR!
    # =========================================================================
    pb = PartBatch("r4_servants", coll)
    sx0, sx1, sy0, sy1, sF = -41.0, -36.0, 35.5, 39.5, 1.20

    # 1) Grounded spiral-rolled reed mat replacing floating-rope `straw_mat.003` (at -39.8, 38.1 -> tucked neatly!)
    add_rolled_reed_mat(pb, -40.25, 38.25, sF, length=0.90, radius=0.068, yaw=0.14)

    # 2) Built-in low bamboo sleeping platform (`គ្រែឫស្សី`) along the north-west wall (x=-40.8..-39.1, y=38.45..39.38)
    bx0, bx1, by0, by1 = -40.82, -38.92, 38.52, 39.38
    bh = 0.34
    for lx in (bx0 + 0.08, (bx0 + bx1) * 0.5, bx1 - 0.08):
        for ly in (by0 + 0.07, by1 - 0.07):
            pb.cyl(bamboo, (lx, ly, sF), (lx, ly, sF + bh), 0.028, 0.026, segs=10)
    # Perimeter frame rails + rattan corner lashings
    pb.cyl(bamboo, (bx0, by0 + 0.06, sF + bh - 0.03), (bx1, by0 + 0.06, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo, (bx0, by1 - 0.06, sF + bh - 0.03), (bx1, by1 - 0.06, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo, (bx0 + 0.06, by0, sF + bh - 0.03), (bx0 + 0.06, by1, sF + bh - 0.03), 0.026, segs=10)
    pb.cyl(bamboo, (bx1 - 0.06, by0, sF + bh - 0.03), (bx1 - 0.06, by1, sF + bh - 0.03), 0.026, segs=10)
    # Split-bamboo deck slats
    n_slats = 16
    for k in range(n_slats):
        sl_x = bx0 + 0.05 + (bx1 - bx0 - 0.10) * (k / (n_slats - 1))
        pb.box(bamboo, (0.085, by1 - by0 - 0.04, 0.016), (sl_x, (by0 + by1) * 0.5, sF + bh + 0.008))
    # Woven reed mat, kapok pillow & folded dusty cotton blanket atop the sleeping platform
    pb.box("M_reed_mat", (1.76, 0.78, 0.012), ((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, sF + bh + 0.022))
    pb.box("M_hp_pillow_gingham", (0.34, 0.46, 0.11), (bx0 + 0.28, (by0 + by1) * 0.5, sF + bh + 0.075), rot=(0, 0, 0.08), bevel=0.038)
    add_folded_cotton_quilt(pb, bx1 - 0.44, (by0 + by1) * 0.5, sF + bh + 0.028, sx=0.58, sy=0.64, yaw=-0.1, mat="M_hp_cotton")
    make_collider_box(coll, "col_fs_servants_bed", bx0, bx1, by0, by1, sF, sF + bh + 0.06, "teak")

    # 3) Earthen charcoal brazier (`ចង្ក្រានធ្យូង`) on clay hearth tray in north-east corner (x=-37.1, y=38.8)
    pb.box(boards, (0.64, 0.56, 0.055), (-37.25, 38.92, sF + 0.0275), bevel=0.004)
    pb.box("M_rk_ash", (0.56, 0.48, 0.028), (-37.25, 38.92, sF + 0.062))
    braz_prof = [
        (0, 0), (0.11, 0), (0.135, 0.09), (0.155, 0.20), (0.165, 0.24),
        (0.145, 0.245), (0.12, 0.14), (0, 0.12),
    ]
    pb.lathe(clay, braz_prof, (-37.25, 38.92, sF + 0.072), segs=18)
    # Blackened earthenware pot resting atop the brazier + kindling sticks beside it
    pb.lathe("M_jar_glaze", [(0, 0), (0.09, 0.01), (0.13, 0.07), (0.12, 0.13), (0.085, 0.16), (0.095, 0.18), (0, 0.17)], (-37.25, 38.92, sF + 0.28), segs=16)
    for k in range(5):
        pb.cyl("M_rk_bark", (-37.72, 38.75 + k * 0.05, sF + 0.03), (-37.42, 38.68 + k * 0.055, sF + 0.032), 0.022, 0.019, segs=7)

    # 4) Terracotta water jar & coconut dipper beside the south-west wall (x=-40.55, y=36.35)
    add_khmer_water_jar_and_dipper(pb, -40.55, 36.35, sF, scale=0.95, yaw=0.7)

    # 5) Wall-mounted bamboo shelf & hanging krama rack along the west wall (x=-40.82, y=36.8..38.1, z=sF+1.25)
    pb.box(boards, (0.28, 1.25, 0.028), (sx0 + 0.18, 37.45, sF + 1.18), bevel=0.003)
    for dy_b in (-0.48, 0.48):
        pb.beam(wood, (sx0 + 0.04, 37.45 + dy_b, sF + 0.94), (sx0 + 0.30, 37.45 + dy_b, sF + 1.16), 0.032, 0.032)
    # Ceramic bowls & small oil bottle seated cleanly on the shelf
    for k, sy_b in enumerate((37.05, 37.30, 37.62)):
        pb.lathe(clay, [(0, 0), (0.042, 0), (0.072, 0.045), (0.076, 0.068), (0.068, 0.068), (0.04, 0.014), (0, 0.012)], (sx0 + 0.18, sy_b, sF + 1.195), segs=16)
    # Hanging bamboo clothes pole attached directly to west wall pegs + draped krama cloth
    pb.cyl(bamboo, (sx0 + 0.16, 36.15, sF + 1.56), (sx0 + 0.16, 36.90, sF + 1.56), 0.014, segs=8)
    for y_p in (36.22, 36.83):
        pb.beam(wood, (sx0 + 0.02, y_p, sF + 1.56), (sx0 + 0.17, y_p, sF + 1.56), 0.020, 0.020)

    def cloth_hang(u, v):
        y = 36.28 + 0.48 * u
        z = sF + 1.55 - 0.62 * v
        x = sx0 + 0.17 + 0.018 * math.sin(u * math.tau * 3.0) * v
        return (x, y, z)

    pb.grid("M_hp_pillow_triangle", cloth_hang, 14, 10, uv_fn=lambda u, v: (u * 1.4, v * 1.6), double_sided=True)

    # 6) Servants' Hut EXTERIOR upgrades:
    #    - Replaced flat-tread ladder (`fs_servants_ladder`) with bamboo handrail
    add_flat_tread_ladder(
        pb,
        foot=(-39.98, 34.58, gnd(-39.98, 34.58)),
        top=(-39.98, 35.46, sF + 0.02),
        width=0.52,
        tread_step=0.24,
        handrail_side=1,
        mat_wood=wood,
        mat_tread=boards,
        mat_iron=iron,
    )
    #    - Propped bamboo window shutter on east wall window (x=-36.0, y=36.1..36.9, z=sF+0.7..1.3)
    add_propped_shutter(pb, sx1, 36.5, sF + 1.32, 0.84, 0.62, (1.0, 0.0), open_angle=0.78)
    #    - Woven bamboo rain visor awning over south doorway (x=-40.4..-39.55, y=35.5)
    pb.beam(wood, (-40.52, sy0, sF + 1.88), (-40.52, sy0 - 0.52, sF + 1.62), 0.035, 0.035)
    pb.beam(wood, (-39.46, sy0, sF + 1.88), (-39.46, sy0 - 0.52, sF + 1.62), 0.035, 0.035)
    pb.box(thatch, (1.18, 0.64, 0.065), (-39.99, sy0 - 0.26, sF + 1.76), rot=(0.46, 0, 0), bevel=0.012)
    #    - Crossed Khmer gable finials at ridge ends (pitch=42 deg -> half_span=2.0 -> ridge z = sF + 1.9 + 2.0*tan(42)=4.90)
    s_ridge = sF + 1.9 + 2.0 * math.tan(math.radians(42.0))
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    #    - Stacked firewood & stoneware rainwater jar neatly under the servants' hut stilts
    g_u = gnd(-37.2, 37.5)
    for r in range(3):
        for k in range(5 - r):
            pb.cyl("M_rk_bark", (-37.65, 37.2 + k * 0.11 + r * 0.055, g_u + 0.05 + r * 0.085), (-36.75, 37.2 + k * 0.11 + r * 0.055, g_u + 0.05 + r * 0.085), 0.048, 0.044, segs=7)
    pb.build(uv_scale_map=out_uv_map, keep_uv_mats={"M_hp_cotton", "M_hp_pillow_triangle"})

    # =========================================================================
    # 4B. KITCHEN HOUSE (`fs_kitchen`: Blender x=-28..-20, y=15.65..22.65, F=2.50)
    # =========================================================================
    pb = PartBatch("r4_kitchen", coll)
    kx0, kx1, ky0, ky1, kF = -28.0, -20.0, 15.65, 22.65, FLOOR

    # 1) Grounded spiral-rolled reed mat replacing floating-rope `straw_mat.002`!
    add_rolled_reed_mat(pb, -24.45, 17.25, kF, length=0.96, radius=0.072, yaw=0.12)

    # 2) Suspended bamboo drying rack (`រនាំងផ្សែង`) above the sand hearth, physically anchored
    #    on 4 taut rattan cords straight up to the overhead rafters/ceiling (`z = kF + 2.08`)!
    hx, hy = kx0 + 1.6, ky1 - 1.4  # (-26.4, 21.25)
    rack_z = kF + 1.52
    for dx_r in (-0.52, 0.52):
        pb.cyl(bamboo, (hx + dx_r, hy - 0.34, rack_z), (hx + dx_r, hy + 0.34, rack_z), 0.016, segs=8)
        for dy_r in (-0.30, 0.30):
            pb.tube(rattan, [(hx + dx_r, hy + dy_r, rack_z), (hx + dx_r, hy + dy_r, kF + 2.12)], 0.005, segs=5)
    for k in range(7):
        ry = hy - 0.30 + 0.60 * (k / 6.0)
        pb.cyl(bamboo, (hx - 0.54, ry, rack_z + 0.014), (hx + 0.54, ry, rack_z + 0.014), 0.010, segs=7)
    # Woven smoked-fish basket & spice jars resting cleanly atop the suspended drying rack
    pb.lathe(rattan, [(0, 0), (0.14, 0), (0.18, 0.06), (0.17, 0.09), (0.14, 0.09), (0.12, 0.015), (0, 0.015)], (hx - 0.24, hy, rack_z + 0.022), segs=16)
    pb.lathe(clay, [(0, 0), (0.06, 0), (0.08, 0.08), (0.05, 0.14), (0.055, 0.16), (0, 0.15)], (hx + 0.22, hy + 0.04, rack_z + 0.022), segs=14)

    # 3) Heavy hardwood round chopping block (`ជ្រញ់`) + forged Khmer cleaver (`កាំបិតផ្គាក់`)
    #    + carved stone spice mortar & pestle (`ត្បាល់បុកគ្រឿង`) beside the kitchen prep table!
    pb.cyl("M_rk_bark", (-25.35, 16.55, kF), (-25.35, 16.55, kF + 0.24), 0.165, 0.158, segs=16)
    pb.cyl(boards, (-25.35, 16.55, kF + 0.238), (-25.35, 16.55, kF + 0.246), 0.152, 0.152, segs=16)
    # Forged iron cleaver blade resting flat on the chopping block
    pb.box(iron, (0.19, 0.085, 0.005), (-25.32, 16.55, kF + 0.252), rot=(0, 0, 0.35))
    pb.cyl("M_hr_dark_teak", (-25.43, 16.51, kF + 0.256), (-25.54, 16.47, kF + 0.262), 0.014, 0.012, segs=8)
    # Carved granite/laterite spice mortar & wooden pestle beside it
    mort_k = [(0, 0), (0.07, 0), (0.095, 0.05), (0.105, 0.14), (0.112, 0.175), (0.085, 0.178), (0.065, 0.08), (0, 0.06)]
    pb.lathe("M_neakta_laterite", mort_k, (-25.72, 16.75, kF), segs=18)
    pb.cyl("M_hr_dark_teak", (-25.72, 16.75, kF + 0.07), (-25.63, 16.82, kF + 0.29), 0.018, 0.014, segs=10)

    # 4) Stacked split firewood neatly beside the hearth & extra terracotta jug on shelf
    for r in range(3):
        for k in range(4 - r):
            pb.cyl("M_rk_bark", (hx + 0.92, hy - 0.30 + k * 0.095 + r * 0.048, kF + 0.042 + r * 0.075), (hx + 1.52, hy - 0.30 + k * 0.095 + r * 0.048, kF + 0.042 + r * 0.075), 0.042, 0.038, segs=7)
    add_khmer_water_jar_and_dipper(pb, -22.25, 16.35, kF, scale=1.05, yaw=1.4)

    # 5) Kitchen House EXTERIOR upgrades:
    #    - Replaced flat-tread west ladder (`fs_kitchen_ladder`) with sturdy handrail
    add_flat_tread_ladder(
        pb,
        foot=(-29.0, 19.10, gnd(-29.0, 19.10)),
        top=(-28.04, 19.10, kF + 0.02),
        width=0.58,
        tread_step=0.25,
        handrail_side=1,
        mat_wood=wood,
        mat_tread=boards,
        mat_iron=iron,
    )
    #    - Propped bamboo shutters on kitchen's 3 windows (south x=-25.95 & -22.15, north x=-23.9)
    add_propped_shutter(pb, -25.95, ky0, kF + 1.52, 0.94, 0.72, (0.0, -1.0), open_angle=0.72)
    add_propped_shutter(pb, -22.15, ky0, kF + 1.52, 0.94, 0.72, (0.0, -1.0), open_angle=0.82)
    add_propped_shutter(pb, -23.90, ky1, kF + 1.52, 1.04, 0.72, (0.0, 1.0), open_angle=0.68)
    #    - Diagonal timber eave knee-braces & crossed Khmer gable finials
    k_ridge = kF + 2.1 + 3.5 * math.tan(math.radians(38.0))
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    pb.build(uv_scale_map=out_uv_map)

    # =========================================================================
    # 4C. RICE BARN (`fs_barn`: Blender x=21..29, y=19.5..25.5, F=1.20, loft=3.55)
    # =========================================================================
    pb = PartBatch("r4_barn", coll)
    bx0_b, bx1_b, by0_b, by1_b, bF, blz = 21.0, 29.0, 19.5, 25.5, 1.20, 3.55

    # 1) Upgraded flat-tread loft stair replacing crude `fs_barn_ladder`
    add_flat_tread_ladder(
        pb,
        foot=(25.10, 22.50, bF),
        top=(25.75, 22.50, blz + 0.04),
        width=0.52,
        tread_step=0.26,
        handrail_side=1,
        mat_wood=wood,
        mat_tread=boards,
        mat_iron=iron,
    )
    # 2) Diagonal loft beam knee-braces supporting the heavy loft girder
    for dy_k in (by0_b + 0.25, by1_b - 0.25):
        pb.beam(wood, (25.75, dy_k, bF + 1.65), (25.75, dy_k + (0.65 if dy_k < 22 else -0.65), blz - 0.08), 0.09, 0.09)
    # 3) Traditional Khmer wooden rice-measuring bushel (`តៅវាល់ស្រូវ`) + bamboo scoop (`ឈ្នាង`)
    pb.box(boards, (0.36, 0.36, 0.32), (22.65, 23.15, bF + 0.16), rot=(0, 0, 0.25), bevel=0.005)
    pb.box(iron, (0.375, 0.375, 0.022), (22.65, 23.15, bF + 0.06), rot=(0, 0, 0.25))
    pb.box(iron, (0.375, 0.375, 0.022), (22.65, 23.15, bF + 0.27), rot=(0, 0, 0.25))
    pb.box("M_rk_straw", (0.31, 0.31, 0.04), (22.65, 23.15, bF + 0.305), rot=(0, 0, 0.25))
    # 4) Wall tool peg rack on south-east barn wall holding 2 curved steel reaping sickles (`កណ្ដៀវ`) & coiled rope
    pb.box(wood, (1.10, 0.036, 0.09), (24.0, by0_b + 0.06, bF + 1.48), bevel=0.004)
    for sx_k in (23.65, 24.05, 24.40):
        pb.cyl(wood, (sx_k, by0_b + 0.06, bF + 1.48), (sx_k, by0_b + 0.16, bF + 1.50), 0.011, segs=7)
    for sx_s in (23.65, 24.05):
        pb.cyl("M_hr_dark_teak", (sx_s, by0_b + 0.12, bF + 1.48), (sx_s, by0_b + 0.12, bF + 1.32), 0.014, segs=8)
        pb.tube(iron, [(sx_s, by0_b + 0.12, bF + 1.32), (sx_s + 0.07, by0_b + 0.12, bF + 1.24), (sx_s + 0.13, by0_b + 0.12, bF + 1.28), (sx_s + 0.15, by0_b + 0.12, bF + 1.36)], 0.007, segs=5)
    for k in range(3):
        pb.torus(rope, (24.40, by0_b + 0.12, bF + 1.32), (0, 1, 0), 0.14 - k * 0.012, 0.011, n=16, m=6)
    # 5) Rice Barn EXTERIOR: diagonal timber cross-bracing between front stilts + iron strap hinges + gable finials
    for py_b in (by0_b, by0_b + 2.0, by1_b - 2.0):
        g1 = gnd(bx0_b, py_b)
        g2 = gnd(bx0_b, py_b + 2.0)
        pb.beam(wood, (bx0_b, py_b, g1 + 0.12), (bx0_b, py_b + 2.0, bF - 0.16), 0.065, 0.065)
        pb.beam(wood, (bx0_b, py_b + 2.0, g2 + 0.12), (bx0_b, py_b, bF - 0.16), 0.065, 0.065)
    b_ridge = bF + 2.5 + 3.0 * math.tan(math.radians(38.0))
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    # (round 5: ridge-end finials moved to export-village-round5-patch.py)
    pb.build(uv_scale_map=out_uv_map)

    # =========================================================================
    # 4D. TOOL SHED (`fs_toolshed`: Blender x=31.5..35.5, y=37.5..40.5)
    # =========================================================================
    pb = PartBatch("r4_toolshed", coll)
    tx0, tx1, ty0, ty1 = 31.5, 35.5, 37.5, 40.5
    tg = min(gnd(x, y) for x in (tx0, tx1) for y in (ty0, ty1))
    # Sturdy grounded timber workbench along the north wall (x=32.8..34.8, y=39.85..40.40)
    wb_x, wb_y = 33.85, 40.08
    wb_h = 0.78
    pb.box(boards, (1.85, 0.56, 0.052), (wb_x, wb_y, tg + wb_h), bevel=0.005)
    for lx in (wb_x - 0.82, wb_x + 0.82):
        for ly in (wb_y - 0.22, wb_y + 0.22):
            pb.box(wood, (0.068, 0.068, wb_h + 0.10), (lx, ly, tg + (wb_h - 0.10) * 0.5), bevel=0.004)
    pb.box(boards, (1.72, 0.44, 0.032), (wb_x, wb_y, tg + 0.24))
    # Whetstone, wooden mallet, hand saw & coiled hemp rope resting cleanly atop workbench
    pb.box("M_neakta_laterite", (0.22, 0.075, 0.042), (wb_x - 0.55, wb_y - 0.08, tg + wb_h + 0.047), rot=(0, 0, 0.15), bevel=0.006)
    pb.cyl(wood, (wb_x - 0.12, wb_y + 0.06, tg + wb_h + 0.062), (wb_x + 0.02, wb_y + 0.09, tg + wb_h + 0.062), 0.036, 0.034, segs=10)
    pb.cyl("M_hr_dark_teak", (wb_x - 0.05, wb_y + 0.07, tg + wb_h + 0.062), (wb_x - 0.14, wb_y - 0.18, tg + wb_h + 0.042), 0.013, 0.011, segs=8)
    for k in range(4):
        pb.torus(rope, (wb_x + 0.52, wb_y, tg + wb_h + 0.036 + k * 0.022), (0, 0, 1), 0.15 - k * 0.008, 0.012, n=16, m=6)
    # Propped bamboo shutter on tool shed's east window (x=35.5, y=38.5..39.1)
    add_propped_shutter(pb, tx1, 38.80, tg + 1.42, 0.64, 0.44, (1.0, 0.0), open_angle=0.72)
    pb.build(uv_scale_map=out_uv_map)

    # =========================================================================
    # 4E. BUFFALO BYRE (`wy_byre`: center ~ (29.0, 5.0)) & SMALL GRANARY (`wy_granary`: ~(32.5, 29.5))
    # =========================================================================
    pb = PartBatch("r4_byre", coll)
    # Traditional carved hardwood Khmer buffalo yoke (`នឹមគោ`) resting cleanly across the byre rail!
    yg = gnd(27.5, 3.2)
    yx, yy = 27.6, 3.05
    pb.box(wood, (1.28, 0.085, 0.078), (yx, yy, yg + 0.88), rot=(0.06, 0, 0.12), bevel=0.014)
    for dx_y in (-0.42, -0.14, 0.14, 0.42):
        pb.cyl(bamboo, (yx + dx_y, yy, yg + 0.58), (yx + dx_y, yy, yg + 0.94), 0.013, 0.011, segs=8)
    # Slatted timber fodder manger filled with golden rice straw inside the buffalo byre
    mg = gnd(28.6, 5.1)
    pb.box(boards, (1.65, 0.52, 0.34), (28.6, 5.1, mg + 0.48), rot=(0, 0, 0.08), bevel=0.006)
    pb.box("M_rk_straw", (1.52, 0.42, 0.14), (28.6, 5.1, mg + 0.68), rot=(0, 0, 0.08), bevel=0.03)
    for lx in (-0.72, 0.72):
        for ly in (-0.20, 0.20):
            pb.box(wood, (0.065, 0.065, 0.60), (28.6 + lx, 5.1 + ly, mg + 0.24))
    pb.build(uv_scale_map=out_uv_map)

    # Small Granary (`wy_granary`): sturdy bamboo access ladder leaning cleanly from ground to sill!
    pb = PartBatch("r4_granary", coll)
    gg_foot = gnd(34.65, 29.95)
    add_flat_tread_ladder(
        pb,
        foot=(34.72, 30.05, gg_foot),
        top=(33.92, 29.95, 1.32),
        width=0.44,
        tread_step=0.25,
        handrail_side=0,
        mat_wood=bamboo,
        mat_tread=bamboo,
        mat_iron=rattan,
    )
    pb.build(uv_scale_map=out_uv_map)


# ------------------------------------------------------------------ Main export entry


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender -b ... -P export-village-round4-patch.py -- <out.glb>")
    out_path = argv[argv.index("--") + 1]

    gnd = make_ground_sampler()

    patch_coll = bpy.data.collections.new("ROUND4_PATCH")
    bpy.context.scene.collection.children.link(patch_coll)

    build_yaymey_and_quilts(patch_coll)
    build_khmer_weaving_loom(patch_coll)
    build_attic_and_stair(patch_coll)
    build_other_houses_upgrades(patch_coll, gnd)

    bpy.ops.object.select_all(action="DESELECT")
    count = 0
    for obj in patch_coll.objects:
        obj.select_set(True)
        count += 1
    bpy.context.view_layer.update()

    print(f"[round4-patch] Exporting {count} objects -> {out_path}")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_materials="EXPORT",
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
    )
    print(f"[round4-patch] Done: {out_path}")


if __name__ == "__main__":
    main()
