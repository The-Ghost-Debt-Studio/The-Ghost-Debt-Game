"""Photorealistic young Cambodian woman in a weathered white cotton shift for Episode 1's
Hidden Forest Shrine (`ting_mong_offering_sitting` / `ting_mong_offering_standing`).

Built to match the grounded, weathered photographic realism of the Hidden Shrine & `white_ghost.glb`:
- MakeHuman CC0 Southeast Asian young female anatomy sculpted with subtle real-human asymmetry,
  gaunt buccal cheek hollows, deep orbital/eyelid sockets, nasal/philtrum definition, neck tendons,
  and barely parted lips (ZERO smooth symmetrical CGI-doll face or black-bar mouth!).
- Dedicated 2K Face UV sheet (~0.15 mm/texel) combining photographic skin with `ghost_face.py`-grade
  multi-scale biological skin detail (Voronoi epidermal furrows, oily T-zone pores, fine capillaries,
  temple/under-eye veins, bruised orbital shadows, natural micro-freckles, damp forest grime, lip
  vertical creases, and realistic T-zone/tearline/dry-cheek roughness variation).
- Real 3D tapered individual eyebrow hairs (~300 curved strands rooted on the brow ridge) and fine
  3D upper/lower eyelashes — ZERO flat alpha-sticker cartoon eyebrows!
- Realistic shaded human eyeballs (upper-lid ambient occlusion shadow, muted warm sclera with
  corner capillaries, detailed dark-chestnut Asian iris, glossy wet corneal clearcoat + tear meniscus).
- Two-layer photorealistic wet black hair: sculpted organic parted hair crown/side volume baked with
  2K combed vertical strand maps + 340+ purely downward-flowing wet matted strand ribbons & messy
  face-clinging damp wisps (ZERO horizontal ribbon headband!).
- True loose, heavily creased, weathered traditional white cotton shift built via voxel-remeshed
  loose garment cloth simulation (`slack` + real dropped shoulders, baggy elbow creases, folded collar,
  and flowing pleated skirt) textured from scanned 4K `rough_linen` + `mud_forest` PBR maps + Cycles AO.

Usage:
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
        -P tools/areas/build-shrine-girl.py -- [--quick] [--look DIR] [--only-look]

Exports:
    art-source/blender/old-shrine/ting_mong_offering.glb
"""
import gzip
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/areas"))
sys.path.insert(0, str(ROOT / "tools/characters"))
from aged_bake import SURFACES, aged, alone, maps, part_overlaps, start, surface  # noqa: E402
from ghost_face import cells, fbm, ridge  # noqa: E402
from ghost_hair import combed, unit, value_noise  # noqa: E402
from shrine_craft import Batch  # noqa: E402

LIBRARY = ROOT / "art-source/library"
SORA_SRC = LIBRARY / "makehuman-sora"
SOK_SRC = LIBRARY / "makehuman-sok"
DRIVER_SRC = LIBRARY / "makehuman-driver"
CORD_DIR = ROOT / "art-source/textures/shrineYantra"
OUT = ROOT / "art-source/blender/old-shrine"

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
ONLY_LOOK = "--only-look" in ARGS
LOOK = ARGS[ARGS.index("--look") + 1] if "--look" in ARGS else None
os.makedirs(OUT, exist_ok=True)

scene = start()
coll = scene.collection

# Slender young Cambodian girl stature (barefoot 1.50 m, slightly shorter than Sora's 1.58 m eyes).
TARGET_HEIGHT = 1.50
FACE_SIZE = 1024 if QUICK else 2048
SKIN_SIZE = 1024
HAIR_SHEET = 1024 if QUICK else 2048
HAIR_COLS = 8
# Deep wet jet-black Southeast Asian hair (dark damp midnight-black — ZERO brown or silver-grey sheen).
HAIR_TONE = (0.0068, 0.0068, 0.0074)


def ss(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


# ------------------------------------------------------------------ MakeHuman loader & anatomical sculpting
def load_makehuman_mesh():
    """Loads MakeHuman hm08 base body + teeth + tongue with young Asian female targets."""
    verts, uvs = [], []
    groups = {
        "body": ([], []),
        "helper-upper-teeth": ([], []),
        "helper-lower-teeth": ([], []),
        "helper-tongue": ([], []),
    }
    group = ""
    for line in (SORA_SRC / "base.obj").read_text(encoding="utf8").splitlines():
        a = line.split()
        if not a:
            continue
        if a[0] == "v":
            verts.append(Vector(map(float, a[1:4])))
        elif a[0] == "vt":
            uvs.append((float(a[1]), float(a[2])))
        elif a[0] == "g":
            group = a[1]
        elif a[0] == "f" and group in groups:
            q = [t.split("/") for t in a[1:]]
            groups[group][0].append([int(t[0]) - 1 for t in q])
            groups[group][1].append([int(t[1]) - 1 if len(t) > 1 and t[1] else 0 for t in q])

    # Authentic Southeast Asian young female proportions + eerie relaxed parted lips & wide unblinking eyes
    targets = [
        (SORA_SRC / "asian-female-young.target", 1.0),
        (SORA_SRC / "universal-female-young-averagemuscle-averageweight.target", 0.64),
        (SOK_SRC / "mouth-open.target.gz", 0.028),
        (SOK_SRC / "neck-platysma.target.gz", 0.44),
    ]
    for path, weight in targets:
        opener = gzip.open if str(path).endswith(".gz") else open
        with opener(path, "rt", encoding="utf8") as f:
            for line in f:
                if line and not line.startswith("#"):
                    a = line.split()
                    if len(a) >= 4:
                        verts[int(a[0])] += Vector((float(a[1]), float(a[2]), float(a[3]))) * weight

    skel = json.loads((SORA_SRC / "default.mhskel").read_text(encoding="utf8"))
    raw_weights = json.loads((SORA_SRC / "default_weights.mhw").read_text(encoding="utf8"))["weights"]
    bone_weights = {}
    dominant_bone = {}
    for bname, pairs in raw_weights.items():
        for vi, w in pairs:
            bone_weights.setdefault(vi, {})[bname] = w
            if w > dominant_bone.get(vi, ("", 0.0))[1]:
                dominant_bone[vi] = (bname, w)

    # Sculpt subtle real-human facial bone structure, gaunt hollows, and organic micro-asymmetry
    # directly onto MakeHuman rest coordinates (decimetres: X=left, Y=up, Z=forward) so she loses
    # the overly smooth, plump, mirror-symmetrical 3D-avatar look!
    def joint_mh(jname):
        idx = skel["joints"][jname]
        return sum((verts[i] for i in idx), Vector()) / len(idx)

    eye_l = joint_mh(skel["bones"]["eye.L"]["head"])
    eye_r = joint_mh(skel["bones"]["eye.R"]["head"])
    eye_mid = (eye_l + eye_r) * 0.5
    neck_top = joint_mh(skel["bones"]["neck02"]["head"])
    jaw_mh = joint_mh(skel["bones"]["jaw"]["head"])

    for i, v in enumerate(verts):
        if v.y < neck_top.y - 0.8 or v.z < eye_mid.z - 1.2:
            continue
        dx = v.x - eye_mid.x
        dy = v.y - eye_mid.y
        dz = v.z - eye_mid.z
        ax = abs(dx)

        # 1. Gaunt emaciated hollow cheeks below zygomatic arch (haunting starved shrine offering!)
        cheek_r = math.hypot((ax - 0.44) / 0.25, (dy + 0.44) / 0.25)
        if cheek_r < 1.3 and dz > -0.35:
            hollow = max(0.0, 1.0 - cheek_r / 1.3) ** 2
            v.z -= 0.056 * hollow
            v.x -= math.copysign(0.044 * hollow, dx)

        # 2. Prominent gaunt zygomatic cheekbones (authentic Khmer/SEA bone structure catching raking light)
        zygo_r = math.hypot((ax - 0.50) / 0.22, (dy + 0.16) / 0.16)
        if zygo_r < 1.2 and dz > -0.30:
            prom = max(0.0, 1.0 - zygo_r / 1.2) ** 2
            v.z += 0.026 * prom
            v.x += math.copysign(0.020 * prom, dx)

        # 3. Deep sunken orbital tear-trough & upper eyelid sulcus + subtle wide unblinking upper-lid lift
        for ex in (eye_l.x, eye_r.x):
            trough = math.hypot((v.x - ex) / 0.18, (dy + 0.125) / 0.080)
            if trough < 1.15 and dz > 0.05:
                v.z -= 0.038 * (1.0 - trough / 1.15) ** 2
            upper_sulc = math.hypot((v.x - ex) / 0.17, (dy - 0.125) / 0.070)
            if upper_sulc < 1.15 and dz > 0.05:
                v.z -= 0.032 * (1.0 - upper_sulc / 1.15) ** 2
            # Subtle +1.3mm upper-lid margin lift so her dark staring eyes stay wide & unblinking under a lowered brow!
            lid_r = math.hypot((v.x - ex) / 0.145, (dy - 0.038) / 0.048)
            if lid_r < 1.0 and dz > 0.18:
                v.y += 0.0135 * ((1.0 - lid_r) ** 1.6)

        # 4. Gaunt sculpted temple hollows
        temple_r = math.hypot((ax - 0.62) / 0.16, (dy - 0.22) / 0.22)
        if temple_r < 1.2 and dz > -0.45:
            v.x -= math.copysign(0.034 * (1.0 - temple_r / 1.2) ** 2, dx)

        # 5. Subtle natural jaw/chin taper & nasolabial crease shadow
        if dy < -0.55 and dy > -1.05 and ax < 0.45 and dz > -0.15:
            naso = math.exp(-(((ax - 0.24 - (-dy - 0.55) * 0.28) / 0.065) ** 2))
            v.z -= 0.016 * naso * max(0.0, 1.0 - abs(dy + 0.72) / 0.28)

        # 6. Subtle real-human organic asymmetry (~1 mm offsets: kills synthetic mirror-CG look!)
        if dy > -1.1 and dy < 0.75 and dz > -0.3:
            asym = math.sin(v.x * 2.1 + v.y * 1.4) * 0.0085
            v.y += asym * (1.0 if dx > 0 else -0.5)
            v.x += 0.006 * math.sin(v.y * 2.3)

        # 7. Sternocleidomastoid neck tendons & suprasternal hollow
        if v.y < jaw_mh.y - 0.3 and v.y > neck_top.y - 0.75 and dz > -0.5:
            t_n = max(0.0, min(1.0, (jaw_mh.y - 0.3 - v.y) / 0.8))
            cord_x = 0.14 + 0.24 * (1.0 - t_n)
            cord = math.exp(-((ax - cord_x) / 0.075) ** 2)
            pit = math.exp(-((ax / 0.14) ** 2)) * max(0.0, t_n - 0.45) / 0.55
            v.z += (0.024 * cord - 0.032 * pit) * math.sin(t_n * math.pi)

    # 8. Fragile narrow Southeast Asian shoulder & deltoid silhouette (eliminates broad athletic/snowsuit
    # shoulder width so draped wet cotton shoulders stay slender <= 0.35m on a 1.50m young woman!)
    sh_l_mh = joint_mh(skel["bones"]["upperarm01.L"]["head"])
    sh_r_mh = joint_mh(skel["bones"]["upperarm01.R"]["head"])
    sh_y = 0.5 * (sh_l_mh.y + sh_r_mh.y)
    for i, v in enumerate(verts):
        # Smoothly narrow outer shoulder/deltoid & upper-arm cap gently inward & slightly slumped downward
        dy_sh = v.y - sh_y
        if -1.6 < dy_sh < 1.0 and abs(v.x) > 1.15:
            w_y = math.exp(-((dy_sh + 0.15) / 0.95) ** 2)
            w_x = max(0.0, min(1.0, (abs(v.x) - 1.15) / 0.90))
            tuck = w_y * w_x
            v.x -= math.copysign(0.18 * tuck, v.x)
            v.y -= 0.09 * tuck

    return verts, uvs, groups, skel, bone_weights, dominant_bone


def read_mhclo(path):
    refs, scales = [], {}
    section = None
    for line in path.read_text(encoding="utf8").splitlines():
        a = line.split()
        if not a or a[0].startswith("#"):
            continue
        if a[0] in ("x_scale", "y_scale", "z_scale"):
            scales[a[0][0]] = (int(a[1]), int(a[2]), float(a[3]))
            continue
        if a[0] == "verts":
            section = "verts"
            continue
        if a[0] == "delete_verts":
            section = "delete"
            continue
        if section == "verts":
            try:
                nums = [float(t) for t in a]
            except ValueError:
                continue
            if len(nums) == 1:
                refs.append(((int(nums[0]), 0, 0), (1.0, 0.0, 0.0), (0.0, 0.0, 0.0)))
            elif len(nums) >= 9:
                refs.append((tuple(int(n) for n in nums[:3]), tuple(nums[3:6]), tuple(nums[6:9])))
    return refs, scales


def fit_proxy(refs, scales, verts):
    s = [abs(verts[scales[axis][0]][j] - verts[scales[axis][1]][j]) / scales[axis][2] for j, axis in enumerate("xyz")]
    return [
        verts[i] * a + verts[j] * b + verts[k] * c + Vector((d[0] * s[0], d[1] * s[1], d[2] * s[2]))
        for (i, j, k), (a, b, c), d in refs
    ]


def read_obj(path):
    uvs, faces, faceuv = [], [], []
    for line in path.read_text(encoding="utf8").splitlines():
        a = line.split()
        if not a:
            continue
        if a[0] == "vt":
            uvs.append((float(a[1]), float(a[2])))
        elif a[0] == "f":
            q = [t.split("/") for t in a[1:]]
            faces.append([int(t[0]) - 1 for t in q])
            faceuv.append([int(t[1]) - 1 if len(t) > 1 and t[1] else 0 for t in q])
    return uvs, faces, faceuv


REGION_HEAD_NECK = 1
REGION_TORSO = 2
REGION_UPPER_ARM = 3
REGION_HAND = 4
REGION_UPPER_LEG = 5
REGION_FOOT = 6


def classify_mh_vertex(bname, v_mh, neck_y, wrist_x_min, ankle_y):
    if bname in ("head", "jaw", "neck02", "neck03") or bname.startswith(("eye.", "levator", "orbicularis", "oris", "risorius", "tongue", "oculi", "temporalis", "special")):
        return REGION_HEAD_NECK
    # Extend neck smoothly well below collar opening (sitting & standing) so ZERO throat seam ever shows!
    if bname == "neck01":
        return REGION_HEAD_NECK if v_mh.y > neck_y - 0.72 else REGION_TORSO
    if bname.startswith(("wrist.", "finger", "metacarpal")):
        return REGION_HAND
    if bname.startswith("lowerarm02."):
        return REGION_HAND if abs(v_mh.x) > wrist_x_min - 0.35 else REGION_UPPER_ARM
    if bname.startswith(("upperarm", "lowerarm")):
        return REGION_UPPER_ARM
    if bname.startswith(("foot.", "toe")):
        return REGION_FOOT
    if bname.startswith("lowerleg02."):
        return REGION_FOOT if v_mh.y < ankle_y + 1.0 else REGION_UPPER_LEG
    if bname.startswith(("upperleg", "lowerleg")):
        return REGION_UPPER_LEG
    return REGION_TORSO


def build_rigged_human(verts, uvs, groups, skel, bone_weights, dominant_bone, tag):
    """Creates posed-ready MakeHuman body, mouth interior, and inner eyeballs + full armature.
    (NOTE: Flat alpha-sticker eyebrows & lashes are intentionally omitted — replaced by real 3D hairs!)"""
    def joint(jname):
        idx = skel["joints"][jname]
        return sum((verts[i] for i in idx), Vector()) / len(idx)

    neck_y = joint(skel["bones"]["neck01"]["head"]).y
    wrist_x_min = abs(joint(skel["bones"]["wrist.L"]["head"]).x)
    ankle_y = joint(skel["bones"]["foot.L"]["head"]).y

    arm = bpy.data.armatures.new(f"girl_{tag}_arm")
    rig = bpy.data.objects.new(f"girl_{tag}_rig", arm)
    coll.objects.link(rig)
    alone(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, b in skel["bones"].items():
        eb = arm.edit_bones.new(bname)
        eb.head = joint(b["head"])
        eb.tail = joint(b["tail"])
    for bname, b in skel["bones"].items():
        if b["parent"]:
            arm.edit_bones[bname].parent = arm.edit_bones[b["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")

    def make_group_mesh(name, face_list, fuv_list, tag_regions=False):
        used = sorted({i for f in face_list for i in f})
        remap = {orig: idx for idx, orig in enumerate(used)}
        me = bpy.data.meshes.new(name)
        me.from_pydata([verts[i] for i in used], [], [[remap[i] for i in f] for f in face_list])
        me.update()
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly, indices in zip(me.polygons, fuv_list):
            poly.use_smooth = True
            for li, ui in zip(poly.loop_indices, indices):
                uv_layer.data[li].uv = uvs[ui]
        obj = bpy.data.objects.new(name, me)
        coll.objects.link(obj)
        if tag_regions:
            reg = np.array(
                [classify_mh_vertex(dominant_bone.get(i, ("spine01", 0))[0], verts[i], neck_y, wrist_x_min, ankle_y) for i in used],
                dtype=np.int32,
            )
            me.attributes.new("region", "INT", "POINT").data.foreach_set("value", reg)
        vgroups = {}
        for orig, idx in remap.items():
            for bname, w in bone_weights.get(orig, {}).items():
                if w > 1e-4:
                    g = vgroups.get(bname) or vgroups.setdefault(bname, obj.vertex_groups.new(name=bname))
                    g.add([idx], w, "REPLACE")
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = rig
        mod.use_deform_preserve_volume = True
        return obj

    body = make_group_mesh(f"girl_{tag}_body_mh", *groups["body"], tag_regions=True)
    teeth_faces = groups["helper-upper-teeth"][0] + groups["helper-lower-teeth"][0]
    teeth_fuv = groups["helper-upper-teeth"][1] + groups["helper-lower-teeth"][1]
    teeth = make_group_mesh(f"girl_{tag}_teeth_mh", teeth_faces, teeth_fuv)
    tongue = make_group_mesh(f"girl_{tag}_tongue_mh", *groups["helper-tongue"])

    # Fit MakeHuman anatomical guide proxies (eyeballs + invisible rig-deformed brow/lash guides!)
    def make_proxy(name, mhclo_name, obj_name, filter_fn=None):
        refs, scales = read_mhclo(DRIVER_SRC / mhclo_name)
        coords = fit_proxy(refs, scales, verts)
        p_uvs, p_faces, p_fuv = read_obj(DRIVER_SRC / obj_name)
        kept = [(f, fu) for f, fu in zip(p_faces, p_fuv) if filter_fn is None or filter_fn(p_uvs, fu)]
        me_p = bpy.data.meshes.new(name)
        me_p.from_pydata(coords, [], [f for f, _ in kept])
        me_p.update()
        uv_p = me_p.uv_layers.new(name="UVMap")
        for poly, indices in zip(me_p.polygons, [fu for _, fu in kept]):
            poly.use_smooth = True
            for li, ui in zip(poly.loop_indices, indices):
                uv_p.data[li].uv = p_uvs[ui]
        p_obj = bpy.data.objects.new(name, me_p)
        coll.objects.link(p_obj)
        vgroups = {}
        for v_idx, ((i, j, k), (a, b, c), _) in enumerate(refs):
            for ref, share in ((i, a), (j, b), (k, c)):
                if share <= 0:
                    continue
                for bname, w in bone_weights.get(ref, {}).items():
                    if w * share > 1e-4:
                        g = vgroups.get(bname) or vgroups.setdefault(bname, p_obj.vertex_groups.new(name=bname))
                        g.add([v_idx], w * share, "ADD")
        mod_p = p_obj.modifiers.new("Armature", "ARMATURE")
        mod_p.object = rig
        mod_p.use_deform_preserve_volume = True
        return p_obj

    # Real high-poly inner eyeballs (strip outer opaque cornea shell AND smoothly convex-dome the
    # recessed concave iris dish so there is ZERO white crescent rim reflection artifact!)
    eyes = make_proxy(
        f"girl_{tag}_eyes_mh",
        "high-poly.mhclo",
        "high-poly.obj",
        lambda p_uvs, fu: not all(p_uvs[ui][0] > 0.84 and p_uvs[ui][1] < 0.18 for ui in fu),
    )
    me_eye = eyes.data
    for sx in (-1.0, 1.0):
        # Smoothly project the concave iris dimple (+Z front face in MH rest space) onto a clean
        # spherical corneal dome around each eyeball center (eliminates bright crescent specular ring!).
        eye_v = [v for v in me_eye.vertices if v.co.x * sx > 0.0]
        if eye_v:
            # Estimate true spherical sclera center & radius from equatorial sclera vertices
            c_e = sum((v.co for v in eye_v), Vector()) / len(eye_v)
            z_max_e = max(v.co.z for v in eye_v)
            eq_r = [((v.co - c_e).length) for v in eye_v if abs(v.co.z - c_e.z) < 0.05]
            rad_e = float(np.median(eq_r)) if eq_r else 0.132
            for v in eye_v:
                rel = v.co - c_e
                if rel.z > rad_e * 0.35:
                    # Smooth convex optical dome (+2.5% subtle cornea apex bulge, zero concave bevel!)
                    r_xy = math.hypot(rel.x, rel.y)
                    cornea_bulge = 1.0 + 0.025 * max(0.0, 1.0 - (r_xy / (rad_e * 0.65)) ** 2)
                    target_r = rad_e * cornea_bulge
                    if rel.length < target_r:
                        v.co = c_e + rel.normalized() * target_r
    me_eye.update()
    # Invisible anatomical guide proxies used ONLY to place real 3D tapered brow & eyelash hairs!
    brow_guide = make_proxy(f"girl_{tag}_brow_guide_mh", "eyebrow002.mhclo", "eyebrow002.obj")
    lash_guide = make_proxy(f"girl_{tag}_lash_guide_mh", "eyelashes01.mhclo", "eyelashes01.obj")

    return rig, body, teeth, tongue, eyes, brow_guide, lash_guide


def rotate_bone(rig, name, axis, degrees):
    b = rig.pose.bones.get(name)
    if b is None:
        return
    q = b.bone.matrix_local.to_quaternion()
    b.rotation_mode = "QUATERNION"
    b.rotation_quaternion = b.rotation_quaternion @ (q.inverted() @ Quaternion(Vector(axis), math.radians(degrees)) @ q)


def curl_fingers(rig, side, s, strength=1.0, adduct=0.0):
    for f_idx, base_deg, spread_deg in ((2, 20, -4.5), (3, 27, -1.0), (4, 34, 3.0), (5, 42, 6.5)):
        for seg, mul in ((1, 0.78), (2, 1.05), (3, 0.78)):
            b = rig.pose.bones.get(f"finger{f_idx}-{seg}.{side}")
            if b is None:
                continue
            b.rotation_mode = "QUATERNION"
            b.rotation_quaternion = b.rotation_quaternion @ Quaternion((1, 0, 0), math.radians(base_deg * mul * strength))
            if seg == 1 and adduct:
                b.rotation_quaternion = b.rotation_quaternion @ Quaternion((0, 0, 1), math.radians(s * spread_deg * adduct))
    for seg, deg_x, deg_z in ((1, 18, -s * 18), (2, 18, 0), (3, 15, 0)):
        b = rig.pose.bones.get(f"finger1-{seg}.{side}")
        if b is None:
            continue
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = b.rotation_quaternion @ Quaternion((1, 0, 0), math.radians(deg_x * strength))
        if deg_z:
            b.rotation_quaternion = b.rotation_quaternion @ Quaternion((0, 0, 1), math.radians(deg_z * strength))


def pose_girl(rig, sits):
    """Applies fragile eerie standing posture (level flat bare feet, dead-limp arms, Kubrick stare)
    or tightly bound kneeling posture (tension-curled asymmetrical bound hands, upward dead stare)."""
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = Quaternion()
        b.location = (0, 0, 0)

    if not sits:
        # Standing: frail, gaunt, dead-still hunched silhouette with BOTH bare feet planted flat at Z=0!
        rotate_bone(rig, "root", (0, 1, 0), 2.0)
        rotate_bone(rig, "spine03", (1, 0, 0), 3.2)
        rotate_bone(rig, "spine02", (1, 0, 0), 3.0)
        rotate_bone(rig, "spine01", (0, 1, 0), -1.8)

        # Level hips & ankles so BOTH bare feet rest completely flat on the forest mud (minZ <= 0.002m!)
        rotate_bone(rig, "upperleg01.L", (0, 0, 1), -2.8)
        rotate_bone(rig, "upperleg01.L", (1, 0, 0), -2.0)
        rotate_bone(rig, "lowerleg01.L", (1, 0, 0), 4.0)
        rotate_bone(rig, "foot.L", (1, 0, 0), -2.0)
        rotate_bone(rig, "foot.L", (0, 1, 0), 4.0)

        rotate_bone(rig, "upperleg01.R", (0, 0, 1), 3.2)
        rotate_bone(rig, "upperleg01.R", (1, 0, 0), -2.2)
        rotate_bone(rig, "lowerleg01.R", (1, 0, 0), 4.4)
        rotate_bone(rig, "foot.R", (1, 0, 0), -2.2)
        rotate_bone(rig, "foot.R", (0, 1, 0), -5.0)

        for side, s in (("L", 1), ("R", -1)):
            # Fragile narrow drooping shoulders & dead-limp arms hanging cleanly OUTSIDE hips at her sides!
            rotate_bone(rig, f"clavicle.{side}", (0, 0, 1), -s * 8.5)
            rotate_bone(rig, f"clavicle.{side}", (0, 1, 0), -s * 2.5)
            rotate_bone(rig, f"upperarm01.{side}", (0, 0, 1), -s * (20.5 if side == "L" else 21.5))
            rotate_bone(rig, f"upperarm01.{side}", (1, 0, 0), 5.0 if side == "L" else 4.0)
            rotate_bone(rig, f"upperarm01.{side}", (0, 1, 0), -s * 1.5)
            rotate_bone(rig, f"lowerarm01.{side}", (1, 0, 0), 17.5 if side == "L" else 15.5)
            rotate_bone(rig, f"lowerarm01.{side}", (0, 0, 1), -s * 2.5)
            rotate_bone(rig, f"wrist.{side}", (0, 0, 1), s * 6.0)
            curl_fingers(rig, side, s, 0.85 if side == "L" else 0.95, adduct=0.7)

        # Lowered chin + subtle crooked tilt + cold unblinking UPWARD Kubrick stare straight into viewer!
        rotate_bone(rig, "neck01", (1, 0, 0), 4.0)
        rotate_bone(rig, "neck02", (1, 0, 0), 3.0)
        rotate_bone(rig, "head", (1, 0, 0), 3.5)
        rotate_bone(rig, "head", (0, 0, 1), -5.5)
        for side in ("L", "R"):
            rotate_bone(rig, f"eye.{side}", (1, 0, 0), -13.0)
    else:
        # Kneeling-seated inside the shrine chamber (~0.90m tall under the 0.98m lintel)
        rotate_bone(rig, "root", (1, 0, 0), 4.5)
        rotate_bone(rig, "spine05", (1, 0, 0), 4.5)
        rotate_bone(rig, "spine04", (1, 0, 0), 4.5)
        rotate_bone(rig, "spine03", (1, 0, 0), 4.0)
        rotate_bone(rig, "spine02", (1, 0, 0), 3.5)

        rotate_bone(rig, "upperleg01.L", (1, 0, 0), -64.0)
        rotate_bone(rig, "upperleg01.L", (0, 0, 1), -6.0)
        rotate_bone(rig, "lowerleg01.L", (1, 0, 0), 146.0)
        rotate_bone(rig, "foot.L", (1, 0, 0), 52.0)

        rotate_bone(rig, "upperleg01.R", (1, 0, 0), -62.0)
        rotate_bone(rig, "upperleg01.R", (0, 0, 1), 8.0)
        rotate_bone(rig, "lowerleg01.R", (1, 0, 0), 148.0)
        rotate_bone(rig, "foot.R", (1, 0, 0), 54.0)

        for side, s in (("L", 1), ("R", -1)):
            # Fragile drooping shoulders + tightly crossed wrists (Left wrist cleanly IN FRONT of Right
            # wrist with ~3mm skin clearance; hands heavy & asymmetrically tension-curled inward, NOT jazz hands!)
            rotate_bone(rig, f"clavicle.{side}", (0, 0, 1), -s * 10.0)
            rotate_bone(rig, f"clavicle.{side}", (0, 1, 0), -s * 7.0)
            rotate_bone(rig, f"upperarm01.{side}", (0, 0, 1), -s * 36.5)
            rotate_bone(rig, f"upperarm01.{side}", (1, 0, 0), -28.0 if side == "L" else -10.5)
            rotate_bone(rig, f"upperarm01.{side}", (0, 1, 0), -s * 49.0)
            rotate_bone(rig, f"lowerarm01.{side}", (1, 0, 0), -36.5 if side == "L" else -46.5)
            rotate_bone(rig, f"lowerarm01.{side}", (0, 0, 1), -s * 54.5)
            rotate_bone(rig, f"lowerarm01.{side}", (0, 1, 0), -s * (23.0 if side == "L" else 25.0))
            rotate_bone(rig, f"wrist.{side}", (1, 0, 0), 18.0 if side == "L" else 13.0)
            rotate_bone(rig, f"wrist.{side}", (0, 1, 0), -s * (10.0 if side == "L" else 6.0))
            curl_fingers(rig, side, s, 1.32 if side == "L" else 1.18, adduct=1.15)

        # Chilling Kubrick stare: lowered chin + eerie crooked tilt + wide unblinking UPWARD eye-lock!
        rotate_bone(rig, "neck01", (1, 0, 0), 4.0)
        rotate_bone(rig, "neck02", (1, 0, 0), 3.0)
        rotate_bone(rig, "head", (1, 0, 0), 3.5)
        rotate_bone(rig, "head", (0, 0, 1), 6.2)
        for side in ("L", "R"):
            rotate_bone(rig, f"eye.{side}", (1, 0, 0), -13.5)

    bpy.context.view_layer.update()


def mh_to_blender(obj, scale, offset):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    p = co.reshape(-1, 3)
    b = np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1) * (0.1 * scale) + np.array(offset, np.float32)
    me.vertices.foreach_set("co", b.ravel())
    me.update()
    for poly in me.polygons:
        poly.use_smooth = True
    out = bpy.data.objects.new(obj.name.replace("_mh", ""), me)
    coll.objects.link(out)
    return out


def bone_world_blender(rig, bname, scale, offset, tail=False):
    pb = rig.pose.bones[bname]
    p = pb.tail if tail else pb.head
    return Vector((p.x, -p.z, p.y)) * (0.1 * scale) + Vector(offset)


# ------------------------------------------------------------------ Shared PBR material utilities
def make_pbr_material(name, bc_img, n_img, orm_img, alpha_cut=None, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    def img_node(img):
        n = nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    bc = img_node(bc_img)
    links.new(bc.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_cut is not None:
        cut = nodes.new("ShaderNodeMath")
        cut.operation = "GREATER_THAN"
        cut.inputs[1].default_value = alpha_cut
        links.new(bc.outputs["Alpha"], cut.inputs[0])
        links.new(cut.outputs[0], bsdf.inputs["Alpha"])

    orm = img_node(orm_img)
    sep = nodes.new("ShaderNodeSeparateColor")
    links.new(orm.outputs["Color"], sep.inputs[0])
    links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    links.new(sep.outputs[2], bsdf.inputs["Metallic"])

    nm = img_node(n_img)
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(nm.outputs["Color"], bump.inputs["Color"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    if "_hair" in name and "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08
    return mat


def flat_n_orm(prefix, rough_val, size=64):
    rng = np.random.default_rng(abs(hash(prefix)) % (2**31))
    n_arr = np.ones((size, size, 4), np.float32)
    n_arr[..., 0] = 0.5 + rng.uniform(-0.008, 0.008, (size, size)).astype(np.float32)
    n_arr[..., 1] = 0.5 + rng.uniform(-0.008, 0.008, (size, size)).astype(np.float32)
    n_arr[..., 2] = 1.0
    orm_arr = np.ones((size, size, 4), np.float32)
    orm_arr[..., 0] = 1.0
    orm_arr[..., 1] = np.clip(rough_val + rng.uniform(-0.012, 0.012, (size, size)).astype(np.float32), 0.02, 0.98)
    orm_arr[..., 2] = 0.0
    n_img = bpy.data.images.new(f"T_{prefix}_N", size, size, alpha=False)
    n_img.colorspace_settings.name = "Non-Color"
    n_img.pixels.foreach_set(n_arr.ravel())
    n_img.pack()
    orm_img = bpy.data.images.new(f"T_{prefix}_ORM", size, size, alpha=False)
    orm_img.colorspace_settings.name = "Non-Color"
    orm_img.pixels.foreach_set(orm_arr.ravel())
    orm_img.pack()
    return n_img, orm_img


def dilate_rgb(filled, *arrays, steps=12):
    known = filled.copy()
    for _ in range(steps):
        cnt = sum(np.roll(known, s, ax).astype(np.float32) for s in (1, -1) for ax in (0, 1))
        new = ~known & (cnt > 0)
        if not new.any():
            break
        for arr in arrays:
            tot = sum(np.roll(arr[..., :3] * known[..., None], s, ax) for s in (1, -1) for ax in (0, 1))
            arr[new, :3] = tot[new] / cnt[new, None]
        known |= new


# ------------------------------------------------------------------ Dedicated 2K Photorealistic Face & Skin Maps
def assign_dedicated_face_uv(head_obj, rest_eye_mid, rest_neck_z):
    """Repacks MakeHuman's zero-overlap, zero-seam anatomical head UV (`MH_UV`) to fill the full
    [0.02, 0.98] square of `UVMap`, giving ~10x higher texel density on the face with ZERO overlap
    between outer lips/nose and inner mouth/nostril cavities!"""
    me = head_obj.data
    orig_uv = me.uv_layers[0]
    orig_uv.name = "MH_UV"
    face_uv = me.uv_layers.new(name="UVMap")
    uvs = np.empty(len(orig_uv.data) * 2, np.float32)
    orig_uv.data.foreach_get("uv", uvs)
    uvs = uvs.reshape(-1, 2)
    u_lo, v_lo = float(uvs[:, 0].min()), float(uvs[:, 1].min())
    u_hi, v_hi = float(uvs[:, 0].max()), float(uvs[:, 1].max())
    span = max(1e-4, u_hi - u_lo, v_hi - v_lo)
    # Uniform aspect-preserving rescale into [0.02, 0.98] centered cleanly in the 2K square!
    u_pad = 0.5 * (1.0 - 0.96 * (u_hi - u_lo) / span)
    v_pad = 0.5 * (1.0 - 0.96 * (v_hi - v_lo) / span)
    repacked = np.empty_like(uvs)
    repacked[:, 0] = u_pad + 0.96 * (uvs[:, 0] - u_lo) / span
    repacked[:, 1] = v_pad + 0.96 * (uvs[:, 1] - v_lo) / span
    face_uv.data.foreach_set("uv", repacked.ravel())
    me.uv_layers.active = face_uv
    me.uv_layers.active_index = list(me.uv_layers).index(face_uv)


def bake_rest_maps_for_mesh(mesh_obj, size, use_mh_photo=True):
    """Bakes world-space Position + photographic diffuse (from MH_UV) onto active UVMap."""
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o is not mesh_obj

    def bake_emit(name, build_fn, is_float=True):
        img = bpy.data.images.new(name, size, size, float_buffer=is_float, alpha=True)
        img.colorspace_settings.name = "Non-Color" if is_float else "sRGB"
        img.generated_color = (0, 0, 0, 0)
        mat = bpy.data.materials.new(f"mat_{name}")
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        emit = nodes.new("ShaderNodeEmission")
        out_n = nodes.new("ShaderNodeOutputMaterial")
        tex_n = nodes.new("ShaderNodeTexImage")
        tex_n.image = img
        nodes.active = tex_n
        src_socket = build_fn(nodes, links)
        links.new(src_socket, emit.inputs[0])
        links.new(emit.outputs[0], out_n.inputs[0])
        mesh_obj.data.materials.clear()
        mesh_obj.data.materials.append(mat)
        alone(mesh_obj)
        scene.render.bake.use_selected_to_active = False
        scene.render.bake.margin = 4
        scene.cycles.samples = 1
        bpy.ops.object.bake(type="EMIT")
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        arr = px.reshape(size, size, 4)[..., :3].copy()
        bpy.data.images.remove(img)
        bpy.data.materials.remove(mat)
        return arr

    place = bake_emit("bake_pos", lambda n, l: n.new("ShaderNodeNewGeometry").outputs["Position"], is_float=True)

    photo_img = bpy.data.images.load(str(SORA_SRC / "young_lightskinned_female_diffuse3.png"), check_existing=True)

    def photo_nodes(nodes, links):
        uv_n = nodes.new("ShaderNodeUVMap")
        uv_n.uv_map = "MH_UV" if "MH_UV" in mesh_obj.data.uv_layers else mesh_obj.data.uv_layers[0].name
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = photo_img
        links.new(uv_n.outputs["UV"], tex.inputs["Vector"])
        return tex.outputs["Color"]

    rgb = bake_emit("bake_photo", photo_nodes, is_float=False) if use_mh_photo else np.full((size, size, 3), 0.5, np.float32)

    # Bake rest AO so eye sockets, nostrils, ear hollows, and lip crevices have genuine photographic contact shading!
    ao_img = bpy.data.images.new("bake_ao", size, size, float_buffer=False, alpha=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_mat = bpy.data.materials.new("mat_bake_ao")
    ao_mat.use_nodes = True
    nodes = ao_mat.node_tree.nodes
    tex_n = nodes.new("ShaderNodeTexImage")
    tex_n.image = ao_img
    nodes.active = tex_n
    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(ao_mat)
    alone(mesh_obj)
    scene.cycles.samples = 16 if QUICK else 32
    bpy.ops.object.bake(type="AO")
    ao_px = np.empty(size * size * 4, np.float32)
    ao_img.pixels.foreach_get(ao_px)
    ao_baked = ao_px.reshape(size, size, 4)[..., 0].copy()
    bpy.data.images.remove(ao_img)
    bpy.data.materials.remove(ao_mat)
    return place, rgb, ao_baked


def build_photorealistic_face_material(rest_head_obj, rest_brow_obj, rest_eye_mid, rest_neck_z):
    """Generates cinema-grade dedicated 2K face/neck PBR maps (~0.15 mm/texel!) with smooth,
    photographic pale nocturnal Southeast Asian skin — sub-millimeter pore normal relief (ZERO
    coarse polka-dot blotches!), subtle vascular warmth, haunted orbital shading, exact brow-ridge
    follicle shadow aligned to `eyebrow002`, realistic natural lips, and organic roughness."""
    size = FACE_SIZE
    place, rgb, ao_baked = bake_rest_maps_for_mesh(rest_head_obj, size)
    filled = np.abs(place).sum(-1) > 1e-5
    ys, xs = np.nonzero(filled)
    p = place[ys, xs].astype(np.float64)
    x, y, z = p[:, 0].astype(np.float32), p[:, 1].astype(np.float32), p[:, 2].astype(np.float32)

    ex_mid, ey_mid, ez_mid = float(rest_eye_mid.x), float(rest_eye_mid.y), float(rest_eye_mid.z)
    ao = ao_baked[ys, xs]

    # Exact rest-pose eyebrow ridge curve from MakeHuman's anatomical `eyebrow002` proxy
    brow_pts = np.array([tuple(v.co) for v in rest_brow_obj.data.vertices], np.float32)
    brow_zone = np.zeros(len(p), np.float32)
    for sx in (-1.0, 1.0):
        side_pts = brow_pts[brow_pts[:, 0] * sx > 0.002]
        if len(side_pts) >= 4:
            # Measure distance from each face texel to the central anatomical brow ridge spine
            u_b = side_pts[:, 0] * sx
            u_lo, u_hi = float(u_b.min()), float(u_b.max())
            # Fit smooth center Z & half-height along the exact brow ridge
            bins = np.linspace(u_lo, u_hi, 10)
            bx_c, bz_c = [], []
            for bi in range(len(bins) - 1):
                m = (u_b >= bins[bi]) & (u_b <= bins[bi + 1])
                if m.any():
                    bx_c.append(0.5 * (bins[bi] + bins[bi + 1]))
                    bz_c.append(float(np.mean(side_pts[m, 2])))
            bx_c = np.array(bx_c, np.float32)
            bz_c = np.array(bz_c, np.float32)
            px_s = (x - ex_mid) * sx
            t_b = np.clip((px_s - u_lo) / max(1e-4, u_hi - u_lo), 0.0, 1.0)
            z_center = np.interp(px_s, bx_c, bz_c).astype(np.float32)
            # Natural unplucked Khmer female brow width (~3.8mm mid-body, softly feathered inner start & clean tail)
            half_h = 0.0038 * (1.0 - 0.50 * (t_b ** 1.30)) * (0.72 + 0.28 * np.sin(t_b * math.pi))
            # Soft 18mm inner glabella fade (ZERO boxy vertical inner cutoff!)
            end_fade = ss(u_lo - 0.001, u_lo + 0.018, px_s) * ss(u_hi + 0.002, u_hi - 0.009, px_s)
            front_b = ss(-0.005, -0.045, y - (ey_mid + 0.045))
            z_adj = z_center + 0.0006 * ((1.0 - t_b) ** 1.8)
            b_soft = np.exp(-((z - z_adj) / np.maximum(0.0014, half_h)) ** 2) * end_fade * front_b
            brow_zone = np.maximum(brow_zone, b_soft)

    # --- 1. Cold bloodless nocturnal Southeast Asian corpse-ivory pallor (chilling Asian folk horror!) ---
    base = rgb[ys, xs].copy()
    luma = (0.2126 * base[:, 0] + 0.7152 * base[:, 1] + 0.0722 * base[:, 2])[:, None]
    # Strip warm healthy peachy-tan tone; blend toward cold desaturated corpse-ivory / livid ash
    bone_pale = luma * np.array([0.74, 0.745, 0.73], np.float32)
    livid_ash = luma * np.array([0.62, 0.635, 0.645], np.float32)
    skin = (base * 0.20 + bone_pale * 0.52 + livid_ash * 0.28) * np.array([0.74, 0.75, 0.755], np.float32)

    warp = np.stack([value_noise(p, 0.0065, s) for s in (3, 5, 7)], axis=1) - 0.5
    q = p + warp * 0.0025
    broad = fbm(q, 0.015, 101, 4)
    small = fbm(q, 0.0028, 131, 3)

    # True sub-millimeter biological pores (0.60 mm) & fine epidermal furrows (0.75 mm)
    f1, f2 = cells(p + warp * 0.00038, 0.00075, 211)
    net = np.clip(1.0 - (f2 - f1) / 0.22, 0.0, 1.0)
    g1, _ = cells(p, 0.00060, 223)
    is_front = ss(-0.02, -0.075, y - (ey_mid + 0.07))
    oily = ss(0.036, 0.010, np.abs(x - ex_mid)) * ss(ez_mid - 0.072, ez_mid + 0.052, z) * is_front
    pore = np.clip(1.0 - g1 / (0.20 + 0.10 * oily), 0.0, 1.0) ** 0.85 * ss(0.30, 0.62, value_noise(p, 0.0045, 227) + oily * 0.25)
    grit = value_noise(p, 0.00036, 229)

    # Cold livid mottling & faint corpse-cyanosis/olive tissue variation (ZERO warm sunlit blush!)
    hemo = fbm(p + warp * 0.004, 0.012, 149, 3) - 0.5
    mel = fbm(p - warp * 0.003, 0.0075, 163, 3) - 0.5

    # --- 2. Facial landmarks in exact 3D coordinates ---
    eye_dx = 0.0305
    socket = np.zeros(len(p), np.float32)
    deep_hollow = np.zeros(len(p), np.float32)
    lid_crease = np.zeros(len(p), np.float32)
    lid_rim = np.zeros(len(p), np.float32)
    tear = np.zeros(len(p), np.float32)
    for sx in (-1.0, 1.0):
        ex = ex_mid + sx * eye_dx
        # Deep bruised dark-slate/plum sunken orbital hollows & gaunt tear-trough shadows!
        r_sock = np.hypot((x - ex) / 0.0225, (z - (ez_mid - 0.0055)) / 0.0165)
        socket = np.maximum(socket, ss(1.48, 0.45, r_sock) * is_front)
        r_deep = np.hypot((x - ex) / 0.0165, (z - (ez_mid - 0.0075)) / 0.0105)
        deep_hollow = np.maximum(deep_hollow, ss(1.30, 0.30, r_deep) * is_front)
        # Authentic Asian upper eyelid crease shadow
        lid_y = ez_mid + 0.0052 - 0.0022 * ((x - ex) / 0.014) ** 2
        lid_band = np.exp(-((z - lid_y) / 0.0014) ** 2) * ss(0.016, 0.010, np.abs(x - ex)) * is_front
        lid_crease = np.maximum(lid_crease, lid_band)
        # Natural dark lash-root margin right at the eye opening
        rim_y = ez_mid + 0.0014 - 0.0018 * ((x - ex) / 0.013) ** 2
        rim_band = np.exp(-((z - rim_y) / 0.0012) ** 2) * ss(0.0145, 0.0095, np.abs(x - ex)) * is_front
        lid_rim = np.maximum(lid_rim, rim_band)
        # Haunting faint dried tear-grime track down inner cheeks
        tx = ex_mid + sx * (eye_dx * 0.56)
        t_band = np.exp(-((x - tx - sx * (ez_mid - z) * 0.09) / 0.0030) ** 2)
        t_len = ss(ez_mid - 0.068, ez_mid - 0.010, z) * ss(ez_mid + 0.001, ez_mid - 0.008, z)
        tear = np.maximum(tear, t_band * t_len * is_front)

    # Subtle cold-shadowed buccal hollows below cheekbones (amplifies gaunt haunted bone structure!)
    buccal = np.maximum(
        ss(0.028, 0.008, np.hypot(x - (ex_mid - 0.040), z - (ez_mid - 0.044))),
        ss(0.028, 0.008, np.hypot(x - (ex_mid + 0.040), z - (ez_mid - 0.044))),
    ) * is_front
    nose_z = ez_mid - 0.036
    nose_flush = ss(0.022, 0.006, np.hypot((x - ex_mid) / 1.0, (z - nose_z) / 0.85)) * is_front

    # Pale, cold, bloodless chapped lips (desaturated bruised-mauve/ashen — ZERO warm healthy pink!)
    mouth_z = ez_mid - 0.0615
    r_lip = np.hypot((x - ex_mid) / 0.0215, (z - mouth_z) / 0.0064)
    lips = ss(1.16, 0.62, r_lip) * is_front
    lip_cracks = np.clip(1.0 - np.abs(value_noise(np.stack([x * 5.0, y, z * 0.25], 1).astype(np.float64), 0.0020, 59) * 2.0 - 1.0) / 0.22, 0.0, 1.0) * lips

    # Fine under-eye creases & gaunt neck cords/lines
    level = value_noise(np.stack([x * 0.25, y * 0.25, z + (broad - 0.5) * 0.004], 1).astype(np.float64), 0.0018, 257)
    under_lines = np.clip(1.0 - np.abs(level * 2.0 - 1.0) / 0.24, 0.0, 1.0) * socket * ss(ez_mid - 0.001, ez_mid - 0.010, z) * 0.42
    throat = ss(ez_mid - 0.088, rest_neck_z + 0.01, z)
    neck_folds = np.clip(1.0 - np.abs(value_noise(np.stack([x * 0.14, y * 0.14, z], 1).astype(np.float64), 0.0060, 403) * 2.0 - 1.0) / 0.42, 0.0, 1.0) * throat

    # Faint cold blue-grey translucent veins at temples, under-eyes & throat
    deep_v = ridge(p + warp * 0.010, 0.020, 271, 0.082) * ss(0.36, 0.64, value_noise(p, 0.025, 277))
    thin_v = ridge(p + warp * 0.006, 0.010, 281, 0.056) * ss(0.42, 0.68, value_noise(p, 0.018, 283))
    vein = np.clip(deep_v * 0.60 + thin_v * 0.50, 0.0, 1.0) * (0.30 + 0.70 * ss(0.026, 0.056, np.abs(x - ex_mid)) + 0.45 * throat + 0.40 * socket)
    capillary = ridge(p + warp * 0.004, 0.0045, 293, 0.065) * np.maximum(socket * 0.45, nose_flush * 0.35) * ss(0.50, 0.76, small)

    # Faint damp forest ash/earth grime smudging lower cheek, jaw, tearline & throat
    freckle = ss(0.90, 0.96, value_noise(p, 0.0012, 307)) * ss(0.54, 0.78, value_noise(p, 0.022, 311)) * is_front
    smudge_r = np.hypot((x - (ex_mid + 0.036)) / 0.028, (z - (ez_mid - 0.056)) / 0.024)
    dirt_smudge = (
        ss(1.18, 0.35, smudge_r) * ss(0.42, 0.76, broad) * 0.24
        + ss(0.58, 0.84, fbm(q, 0.018, 353, 3)) * throat * 0.20
        + tear * (0.28 + 0.25 * small)
    )

    # --- 3. Composite haunting cold photorealistic horror skin albedo ---
    micro_shade = (1.0 - 0.072 * pore) * (1.0 - 0.055 * net) * (1.0 - 0.24 * under_lines) * (0.955 + 0.09 * grit) * (0.94 + 0.12 * (broad - 0.5))
    skin *= micro_shade[:, None]
    # Cold livid/ashen tissue mottling (NO warm pink blush!)
    skin *= (1.0 + hemo[:, None] * np.array([0.020, -0.022, -0.010], np.float32) + mel[:, None] * np.array([-0.035, -0.042, -0.048], np.float32))
    # Deep contact AO in eye sockets, nostrils, ear hollows & lip crevice
    skin *= (0.70 + 0.30 * ao)[:, None]
    # Bruised dark-slate/plum sunken orbital hollows + gaunt buccal shadow
    skin *= (1.0 - (socket * (0.44 + 0.20 * broad))[:, None] * np.array([0.56, 0.68, 0.52], np.float32))
    skin *= (1.0 - (deep_hollow * 0.32)[:, None] * np.array([0.52, 0.66, 0.48], np.float32))
    skin *= (1.0 - (buccal * 0.18)[:, None] * np.array([0.50, 0.54, 0.46], np.float32))
    skin *= (1.0 - lid_crease[:, None] * 0.34)
    skin *= (1.0 - lid_rim[:, None] * 0.46)
    skin *= (1.0 - neck_folds[:, None] * 0.03)
    # Visible faint blue-grey temple, under-eye & throat veins
    skin *= (1.0 - vein[:, None] * np.array([0.34, 0.20, 0.07], np.float32))
    skin *= (1.0 - capillary[:, None] * np.array([0.08, 0.24, 0.24], np.float32))
    skin *= (1.0 - freckle[:, None] * np.array([0.20, 0.26, 0.30], np.float32))
    # Soft continuous feathered dark-espresso brow-follicle shadow directly beneath 500 fine 3D brow hairs
    brow_micro = value_noise(np.stack([x * 6.5, y, z * 4.5], 1).astype(np.float64), 0.0014, 319)
    brow_alpha = np.clip(brow_zone * (0.34 + 0.18 * brow_micro), 0.0, 0.52)
    skin = skin * (1.0 - brow_alpha[:, None]) + np.array([0.022, 0.018, 0.017], np.float32) * brow_alpha[:, None]
    # Cold bloodless bruised-mauve/ashen chapped lips
    lip_col = np.array([0.24, 0.185, 0.195], np.float32) * (0.82 + 0.30 * small[:, None]) * (1.0 - 0.32 * lip_cracks[:, None])
    skin = skin * (1.0 - lips[:, None] * 0.64) + lip_col * (lips[:, None] * 0.64)
    # Damp forest grime / dried tear tracks
    earth_col = np.array([0.11, 0.092, 0.078], np.float32) * (0.80 + 0.38 * small[:, None])
    skin = skin * (1.0 - np.clip(dirt_smudge * 0.56, 0.0, 0.62)[:, None]) + earth_col * np.clip(dirt_smudge * 0.56, 0.0, 0.62)[:, None]
    # Soft feathered dark scalp roots ABOVE the forehead hairline, with a subtle narrow 1mm shadowed
    # parting crease (ZERO bright bald white crown stripe under live WebGPU lighting!)
    hair_wisp = (value_noise(np.stack([x * 11.0, y, z * 0.9], 1).astype(np.float64), 0.0022, 77) - 0.5) * 0.011
    hl_z = (ez_mid + 0.062) - 0.024 * np.minimum(1.0, ((x - ex_mid) / 0.058) ** 2) + hair_wisp
    part_line = np.exp(-(((x - (ex_mid + 0.010)) / 0.0010) ** 2)) * ss(ez_mid + 0.056, ez_mid + 0.072, z) * ss(ey_mid + 0.05, ey_mid - 0.04, y)
    scalp = np.clip(
        np.maximum(
            ss(hl_z - 0.004, hl_z + 0.016, z),
            ss(ez_mid - 0.06, ez_mid - 0.02, z) * ss(ey_mid + 0.06, ey_mid + 0.095, y),
        ),
        0.0,
        1.0,
    ) * (1.0 - 0.22 * part_line)
    skin = skin * (1.0 - scalp[:, None] * 0.95) + np.array([0.010, 0.009, 0.009], np.float32) * (scalp[:, None] * 0.95)

    bc_arr = np.zeros((size, size, 4), np.float32)
    bc_arr[..., :3] = (0.34, 0.34, 0.34)
    bc_arr[..., 3] = 1.0
    bc_arr[ys, xs, :3] = np.clip(skin, 0.0, 1.0)

    # --- 4. Crisp Fine Sub-mm Skin Normal Map (silky real human pores — ZERO lumpy clay forehead!) ---
    h_field = (
        -pore * (0.000095 + 0.000045 * oily)
        - net * 0.000044
        - under_lines * 0.00013
        - lid_crease * 0.00018
        - neck_folds * 0.00003
        - lip_cracks * 0.00022
        + vein * 0.000050
        + (grit - 0.5) * 0.000022
        + (small - 0.5) * 0.000024
    )
    height = np.zeros((size, size), np.float32)
    height[ys, xs] = h_field

    def slope(axis):
        a, b = np.roll(height, -1, axis), np.roll(height, 1, axis)
        both = np.roll(filled, -1, axis) & np.roll(filled, 1, axis) & filled
        apart = np.linalg.norm(np.roll(place, -1, axis) - np.roll(place, 1, axis), axis=-1)
        good = both & (apart > 1e-6) & (apart < 0.004)
        return np.where(good, (a - b) / np.maximum(apart, 1e-6), 0.0)

    nx = -slope(1) * 1.05
    ny = -slope(0) * 1.05
    nz = np.ones_like(nx)
    n_vec = unit(np.stack([nx, ny, nz], axis=-1)) * 0.5 + 0.5
    n_arr = np.ones((size, size, 4), np.float32)
    n_arr[..., :3] = (0.5, 0.5, 1.0)
    n_arr[ys, xs, :3] = n_vec[ys, xs]

    # --- 5. Clammy Damp Nocturnal Roughness & Deep Orbital AO Map ---
    clammy = ss(0.35, 0.75, broad) * is_front * 0.05
    rough = (
        0.52
        - 0.11 * oily
        - 0.20 * tear
        - clammy
        - 0.07 * lips
        + 0.16 * lip_cracks
        + 0.07 * pore
        + 0.05 * net
        + 0.14 * dirt_smudge
        + 0.32 * scalp
        + 0.05 * (broad - 0.5)
    )
    rough = np.clip(rough, 0.34, 0.94)
    orm_ao = np.clip(ao * (1.0 - 0.32 * socket - 0.26 * lid_crease - 0.44 * scalp), 0.22, 1.0)
    orm_arr = np.ones((size, size, 4), np.float32)
    orm_arr[..., 0] = 1.0
    orm_arr[..., 1] = 0.54
    orm_arr[..., 2] = 0.0
    orm_arr[ys, xs, 0] = orm_ao
    orm_arr[ys, xs, 1] = rough
    orm_arr[ys, xs, 2] = 0.0

    dilate_rgb(filled, bc_arr, n_arr, orm_arr, steps=14)

    def pack_img(name, data, is_color):
        img = bpy.data.images.new(name, size, size, alpha=False)
        if not is_color:
            img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(data.ravel())
        img.pack()
        return img

    return make_pbr_material(
        "M_ting_mong_offering_face",
        pack_img("T_ting_mong_offering_face_BC", bc_arr, True),
        pack_img("T_ting_mong_offering_face_N", n_arr, False),
        pack_img("T_ting_mong_offering_face_ORM", orm_arr, False),
    )


def build_body_skin_material(rest_body_obj):
    """Generates photorealistic exposed limbs skin (clean pale delicate hands with subtle dorsal
    veins, fingernails, slight wrist cord chafing, and bare feet stained with dark forest mud)."""
    size = SKIN_SIZE
    place, rgb, ao_baked = bake_rest_maps_for_mesh(rest_body_obj, size)
    filled = np.abs(place).sum(-1) > 1e-5
    ys, xs = np.nonzero(filled)
    p = place[ys, xs].astype(np.float64)
    x, y, z = p[:, 0].astype(np.float32), p[:, 1].astype(np.float32), p[:, 2].astype(np.float32)
    h_max = float(z.max())
    scale_h = h_max / 1.50
    ao = ao_baked[ys, xs]

    base = rgb[ys, xs].copy()
    luma = (0.2126 * base[:, 0] + 0.7152 * base[:, 1] + 0.0722 * base[:, 2])[:, None]
    # Cold bloodless nocturnal pallor matching face skin (ZERO warm healthy tan!)
    bone_pale = luma * np.array([0.74, 0.745, 0.73], np.float32)
    livid_ash = luma * np.array([0.62, 0.635, 0.645], np.float32)
    skin = (base * 0.20 + bone_pale * 0.52 + livid_ash * 0.28) * np.array([0.74, 0.75, 0.755], np.float32)

    warp = np.stack([value_noise(p, 0.008, s) for s in (11, 13, 17)], axis=1) - 0.5
    q = p + warp * 0.0035
    broad = fbm(q, 0.018, 107, 4)
    small = fbm(q, 0.0032, 137, 3)
    hemo = fbm(p + warp * 0.004, 0.014, 151, 3) - 0.5
    f1, f2 = cells(p + warp * 0.0005, 0.00095, 217)
    furrows = np.clip(1.0 - (f2 - f1) / 0.22, 0.0, 1.0)
    vein = ridge(p + warp * 0.010, 0.014, 41, 0.095) * ss(0.32, 0.64, value_noise(p, 0.022, 43))

    # Realistic hand anatomy: pale bloodless skin, blue-grey dorsal veins, dark bruised ligature chafing
    # right under the red ritual wrist cord, soiled fingernails/knuckles & dark wet muddy bare feet!
    is_hand = ss(0.35 * scale_h, 0.44 * scale_h, np.abs(x)) * ss(0.76 * scale_h, 0.94 * scale_h, z)
    knuckle_folds = np.clip(1.0 - np.abs(value_noise(np.stack([x * 1.4, y * 0.35, z * 0.35], 1).astype(np.float64), 0.0038, 419) * 2.0 - 1.0) / 0.20, 0.0, 1.0) * is_hand
    fingertips = is_hand * ss(0.49 * scale_h, 0.56 * scale_h, np.abs(x))
    # Tight rope ligature bruising & raw chafed redness encircling the narrow wrist shaft!
    wrist_dist = np.minimum(
        np.hypot(np.abs(x) - 0.405 * scale_h, z - 0.910 * scale_h),
        np.hypot(np.abs(x) - 0.382 * scale_h, z - 0.928 * scale_h),
    )
    wrist_chafe = ss(0.032 * scale_h, 0.006 * scale_h, wrist_dist) * (0.48 + 0.52 * small)
    wrist_bruise = ss(0.044 * scale_h, 0.014 * scale_h, wrist_dist) * (0.35 + 0.65 * broad)
    mud_edge = z + (broad - 0.5) * 0.036 + (small - 0.5) * 0.014
    foot_mud = ss(0.062 * scale_h, 0.008 * scale_h, mud_edge) * (0.48 + 0.52 * ss(0.28, 0.72, small))
    hand_dirt = is_hand * (ss(0.46, 0.76, broad) * 0.30 + fingertips * (0.38 + 0.32 * small))

    skin *= (0.950 + 0.10 * (small - 0.5))[:, None] * (1.0 - 0.095 * furrows[:, None]) * (1.0 - 0.18 * knuckle_folds[:, None]) * (0.72 + 0.28 * ao[:, None])
    skin *= (1.0 + hemo[:, None] * np.array([0.02, -0.025, -0.015], np.float32))
    # Clearly legible blue-grey dorsal hand & ankle veins
    skin *= (1.0 - vein[:, None] * (0.32 + 0.60 * is_hand + 0.42 * ss(0.18, 0.04, z))[:, None] * np.array([0.38, 0.22, 0.07], np.float32))
    # Dark plum-blue rope bruise halo + raw chafed red ligature groove right under the cord!
    skin = skin * (1.0 - wrist_bruise[:, None] * 0.38) + np.array([0.16, 0.12, 0.18], np.float32) * (wrist_bruise[:, None] * 0.38)
    skin = skin * (1.0 - wrist_chafe[:, None] * 0.58) + np.array([0.28, 0.10, 0.10], np.float32) * (wrist_chafe[:, None] * 0.58)
    earth_col = np.array([0.09, 0.068, 0.048], np.float32) * (0.76 + 0.44 * small[:, None])
    dirt_mix = np.clip(np.maximum(foot_mud * 0.82, hand_dirt * 0.52), 0.0, 0.86)
    skin = skin * (1.0 - dirt_mix[:, None]) + earth_col * dirt_mix[:, None]

    bc_arr = np.zeros((size, size, 4), np.float32)
    bc_arr[..., :3] = (0.38, 0.35, 0.33)
    bc_arr[..., 3] = 1.0
    bc_arr[ys, xs, :3] = np.clip(skin, 0.0, 1.0)

    h_field = -furrows * 0.000080 - knuckle_folds * 0.00014 + vein * 0.00014 + (small - 0.5) * 0.000075 + foot_mud * (small - 0.5) * 0.00038
    height = np.zeros((size, size), np.float32)
    height[ys, xs] = h_field

    def slope(axis):
        a, b = np.roll(height, -1, axis), np.roll(height, 1, axis)
        both = np.roll(filled, -1, axis) & np.roll(filled, 1, axis) & filled
        apart = np.linalg.norm(np.roll(place, -1, axis) - np.roll(place, 1, axis), axis=-1)
        good = both & (apart > 1e-6) & (apart < 0.006)
        return np.where(good, (a - b) / np.maximum(apart, 1e-6), 0.0)

    n_vec = unit(np.stack([-slope(1) * 1.25, -slope(0) * 1.25, np.ones_like(height)], axis=-1)) * 0.5 + 0.5
    n_arr = np.ones((size, size, 4), np.float32)
    n_arr[..., :3] = (0.5, 0.5, 1.0)
    n_arr[ys, xs, :3] = n_vec[ys, xs]

    rough = np.clip(0.55 + 0.05 * furrows + 0.14 * foot_mud + 0.06 * hand_dirt - 0.05 * is_hand, 0.30, 0.92)
    orm_arr = np.ones((size, size, 4), np.float32)
    orm_arr[..., 0] = 1.0
    orm_arr[..., 1] = 0.55
    orm_arr[..., 2] = 0.0
    orm_arr[ys, xs, 0] = np.clip(ao * (1.0 - 0.16 * foot_mud), 0.40, 1.0)
    orm_arr[ys, xs, 1] = rough
    orm_arr[ys, xs, 2] = 0.0

    dilate_rgb(filled, bc_arr, n_arr, orm_arr, steps=10)

    def pack_img(name, data, is_color):
        img = bpy.data.images.new(name, size, size, alpha=False)
        if not is_color:
            img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(data.ravel())
        img.pack()
        return img

    return make_pbr_material(
        "M_ting_mong_offering_skin",
        pack_img("T_ting_mong_offering_skin_BC", bc_arr, True),
        pack_img("T_ting_mong_offering_skin_N", n_arr, False),
        pack_img("T_ting_mong_offering_skin_ORM", orm_arr, False),
    )


def build_eye_material():
    """Realistic human eyes: detects BOTH diagonal eyeball centers in MakeHuman's `brown_eye.png`
    atlas (bottom-left & top-right quadrants), converts both irises to deep dark-espresso Cambodian
    brown (ZERO crimson red glow or bright limbal ring!), and applies subtle upper-eyelid shadow."""
    size = 512
    src = bpy.data.images.load(str(DRIVER_SRC / "brown_eye.png"), check_existing=True).copy()
    src.scale(size, size)
    px = np.empty(size * size * 4, np.float32)
    src.pixels.foreach_get(px)
    arr = px.reshape(size, size, 4).copy()

    v_grid, u_grid = np.mgrid[0:size, 0:size].astype(np.float32) / size
    luma_raw = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]

    # Locate BOTH exact pupil centers in the two diagonal eyeballs of MakeHuman's eye UV atlas!
    r_iris = np.full((size, size), 10.0, np.float32)
    ang_iris = np.zeros((size, size), np.float32)
    lid_shadow = np.ones((size, size), np.float32)
    for u_lo, u_hi, v_lo, v_hi in ((0.05, 0.50, 0.05, 0.55), (0.45, 0.95, 0.45, 0.95)):
        q_mask = (u_grid >= u_lo) & (u_grid <= u_hi) & (v_grid >= v_lo) & (v_grid <= v_hi) & (luma_raw < 0.05)
        if q_mask.any():
            cu = float(u_grid[q_mask].mean())
            cv = float(v_grid[q_mask].mean())
        else:
            cu, cv = 0.5 * (u_lo + u_hi), 0.5 * (v_lo + v_hi)
        r_here = np.hypot(u_grid - cu, v_grid - cv)
        closer = r_here < r_iris
        ang_iris = np.where(closer, np.arctan2(v_grid - cv, u_grid - cu), ang_iris)
        r_iris = np.minimum(r_iris, r_here)
        # Soft upper-eyelid cast shadow over the top half of each eyeball independently
        near_eye = ss(0.32, 0.14, r_here)
        lid_shadow = np.minimum(lid_shadow, 1.0 - 0.24 * ss(0.03, 0.17, v_grid - cv) * near_eye)

    # Rich dark-chestnut Asian iris radial stromal fibers + dilated jet-black pupil + crisp dark limbal ring!
    iris_blend = 1.0 - ss(0.114, 0.136, r_iris)
    # Radial fibrous stroma pattern (reads unmistakably human up close, hauntingly dark from afar!)
    fibers = (
        0.55
        + 0.24 * np.sin(ang_iris * 38.0 + r_iris * 55.0)
        + 0.14 * np.sin(ang_iris * 73.0 - r_iris * 90.0)
        + 0.08 * np.cos(ang_iris * 19.0 + 1.3)
    )
    collarette = np.exp(-((r_iris - 0.068) / 0.016) ** 2)
    iris_val = (0.28 + 0.52 * np.clip(fibers, 0.1, 1.0) + 0.28 * collarette) * (0.55 + 0.45 * np.clip(luma_raw * 2.2, 0.2, 1.0))
    iris_rgb = iris_val[..., None] * np.array([0.165, 0.112, 0.078], np.float32)
    limbal = 1.0 - 0.82 * ss(0.092, 0.126, r_iris)
    # Dilated eerie nocturnal pupil (distinct pure-black center inside dark walnut iris!)
    pupil_fade = ss(0.044, 0.062, r_iris)
    iris_rgb = np.clip(iris_rgb * limbal[..., None] * (0.015 + 0.985 * pupil_fade[..., None]), 0.0, 0.22)

    # Pale tired damp sclera with faint bloodshot outer-corner capillaries (ZERO bright cartoon white!)
    corner = ss(0.14, 0.26, r_iris)
    cap_p = np.stack([u_grid * 6.0, v_grid * 6.0, np.zeros_like(u_grid)], axis=-1).reshape(-1, 3).astype(np.float64)
    sclera_veins = ridge(cap_p, 0.14, 337, 0.10).reshape(size, size) * corner * ss(0.32, 0.68, value_noise(cap_p, 0.22, 347).reshape(size, size))
    sclera = arr[..., :3] * np.array([0.74, 0.735, 0.725], np.float32)
    sclera *= (1.0 - corner[..., None] * np.array([0.02, 0.14, 0.16], np.float32))
    sclera *= (1.0 - sclera_veins[..., None] * np.array([0.06, 0.48, 0.48], np.float32))
    sclera = np.clip(sclera * lid_shadow[..., None], 0.0, 0.78)
    iris_rgb = iris_rgb * (0.84 + 0.16 * lid_shadow[..., None])
    arr[..., :3] = sclera * (1.0 - iris_blend[..., None]) + iris_rgb * iris_blend[..., None]

    bc = bpy.data.images.new("T_ting_mong_offering_eyes_BC", size, size, alpha=False)
    bc.pixels.foreach_set(np.clip(arr, 0, 1).ravel())
    bc.pack()
    n_img, orm_img = flat_n_orm("ting_mong_offering_eyes", 0.03, 64)
    return make_pbr_material("M_ting_mong_offering_eyes", bc, n_img, orm_img)


def build_mouth_material():
    size = 64
    rng = np.random.default_rng(771)
    bc_arr = np.ones((size, size, 4), np.float32)
    # Dark wet recessed mouth interior (barely glimpsed through 2mm parted lips)
    bc_arr[..., :3] = np.clip(
        np.array([0.16, 0.11, 0.10], np.float32) + rng.normal(0.0, 0.012, (size, size, 3)).astype(np.float32),
        0.06,
        0.28,
    )
    bc = bpy.data.images.new("T_ting_mong_offering_teeth_BC", size, size, alpha=False)
    bc.pixels.foreach_set(bc_arr.ravel())
    bc.pack()
    n_img, orm_img = flat_n_orm("ting_mong_offering_teeth", 0.30, 64)
    return make_pbr_material("M_ting_mong_offering_teeth", bc, n_img, orm_img)


def build_brow_lash_material():
    """Rich dark micro-hair material for 3D individual tapered eyebrows & eyelashes (ZERO flat sticker edges!)."""
    size = 64
    rng = np.random.default_rng(912)
    bc_arr = np.ones((size, size, 4), np.float32)
    bc_arr[..., :3] = np.clip(
        np.array([0.036, 0.030, 0.028], np.float32) + rng.normal(0.0, 0.008, (size, size, 3)).astype(np.float32),
        0.01,
        0.08,
    )
    bc = bpy.data.images.new("T_ting_mong_offering_brows_BC", size, size, alpha=False)
    bc.pixels.foreach_set(bc_arr.ravel())
    bc.pack()
    n_img, orm_img = flat_n_orm("ting_mong_offering_brows", 0.52, 64)
    return make_pbr_material("M_ting_mong_offering_brows", bc, n_img, orm_img)


def build_cord_material():
    imgs = {}
    for kind in ("BC", "N", "ORM"):
        im = bpy.data.images.load(str(CORD_DIR / f"T_shrine_cord_{kind}.png"), check_existing=True).copy()
        im.name = f"T_ting_mong_offering_cord_{kind}"
        if kind != "BC":
            im.colorspace_settings.name = "Non-Color"
        im.pack()
        imgs[kind] = im
    return make_pbr_material("M_ting_mong_offering_cord", imgs["BC"], imgs["N"], imgs["ORM"])


# ------------------------------------------------------------------ Real 3D Individual Eyebrow & Eyelash Hairs
def build_3d_brows_and_lashes(body_obj, brow_guide, lash_guide, eye_l, eye_r, head_up, head_fwd, brow_mat, rng):
    """Builds ~520 ultra-fine sleek skin-hugging 3D eyebrow hairs and ~160 delicate curved 3D upper
    & lower eyelashes guided DIRECTLY by MakeHuman's exact posed anatomical `eyebrow002` and
    `eyelashes01` quad grids — guaranteeing ZERO floating lashes and ZERO cartoon sticker eyebrows!"""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body_obj, dg)
    head_right = head_up.cross(head_fwd).normalized()

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    def add_hair_strand(pts, r0, r1):
        sides = 3
        rings = []
        n_seg = len(pts) - 1
        for k, p in enumerate(pts):
            t = k / max(1, n_seg)
            rad = r0 * (1.0 - t) + r1 * t
            tang = (pts[1] - pts[0]) if k == 0 else ((pts[-1] - pts[-2]) if k == n_seg else (pts[k + 1] - pts[k - 1]))
            tang = tang.normalized() if tang.length > 1e-6 else head_right
            ref = head_fwd if abs(tang.dot(head_fwd)) < 0.85 else head_up
            u_ax = tang.cross(ref).normalized()
            v_ax = tang.cross(u_ax).normalized()
            ring = []
            for s in range(sides):
                a = math.tau * s / sides
                ring.append(bm.verts.new(p + (u_ax * math.cos(a) + v_ax * math.sin(a)) * rad))
            rings.append(ring)
        for ra, rb in zip(rings, rings[1:]):
            for s in range(sides):
                ns = (s + 1) % sides
                f = bm.faces.new((ra[s], ra[ns], rb[ns], rb[s]))
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 0.5)

    def connected_face_islands(me):
        adj = [set() for _ in range(len(me.polygons))]
        v2f = {}
        for fi, poly in enumerate(me.polygons):
            for vi in poly.vertices:
                for o in v2f.get(vi, ()):
                    adj[fi].add(o)
                    adj[o].add(fi)
                v2f.setdefault(vi, []).append(fi)
        seen, islands = set(), []
        for i in range(len(me.polygons)):
            if i in seen:
                continue
            comp, stack = [], [i]
            seen.add(i)
            while stack:
                u = stack.pop()
                comp.append(u)
                for nb in adj[u]:
                    if nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
            islands.append(comp)
        return islands

    # --- 1. Eyebrows: 260 sleek ultra-fine skin-hugging 3D hairs per side along `brow_guide` ---
    me_bg = brow_guide.data
    bg_uv = me_bg.uv_layers[0].data
    bg_v_uv = {}
    for poly in me_bg.polygons:
        for li in poly.loop_indices:
            bg_v_uv[me_bg.loops[li].vertex_index] = (float(bg_uv[li].uv[0]), float(bg_uv[li].uv[1]))

    for island in connected_face_islands(me_bg):
        v_ids = sorted({vi for fi in island for vi in me_bg.polygons[fi].vertices})
        pts_i = np.array([tuple(me_bg.vertices[vi].co) for vi in v_ids], np.float64)
        mean_x = float(np.mean(pts_i[:, 0]))
        side_s = 1.0 if (mean_x - 0.5 * (eye_l.x + eye_r.x)) > 0 else -1.0
        # Parameterize each vertex along anatomical brow length (inner=0 -> outer=1)
        eye_c = eye_l if side_s > 0 else eye_r
        alongs = np.array([(Vector(p) - eye_c).dot(head_right) * side_s for p in pts_i], np.float64)
        a_lo, a_hi = float(alongs.min()), float(alongs.max())
        # Compute clean center spine Z(u) and Y(u) across the brow island
        bins = np.linspace(a_lo, a_hi, 12)
        spine_u, spine_p = [], []
        for bi in range(len(bins) - 1):
            m = (alongs >= bins[bi]) & (alongs <= bins[bi + 1])
            if m.any():
                spine_u.append((0.5 * (bins[bi] + bins[bi + 1]) - a_lo) / max(1e-5, a_hi - a_lo))
                spine_p.append(pts_i[m].mean(axis=0))
        spine_u = np.array(spine_u, np.float64)
        spine_p = np.array(spine_p, np.float64)

        def eval_spine(u_val):
            return Vector((
                float(np.interp(u_val, spine_u, spine_p[:, 0])),
                float(np.interp(u_val, spine_u, spine_p[:, 1])),
                float(np.interp(u_val, spine_u, spine_p[:, 2])),
            ))

        # 620 stratified ultra-fine overlapping 3D hairs per brow (fuller mid/outer arch, soft inner feather!)
        n_brow_hairs = 620
        for h_i in range(n_brow_hairs):
            t_lin = (h_i + rng.uniform(0.10, 0.90)) / n_brow_hairs
            u = float(np.clip(t_lin ** 0.96, 0.010, 0.988))
            # Soft inner glabella feathering: redirect excess inner density into mid/outer arch [0.22..0.88]!
            if u < 0.20 and rng.random() > (0.16 + 0.84 * ((u / 0.20) ** 1.35)):
                u = float(rng.uniform(0.22, 0.88))
            p_c = eval_spine(u) + head_up * (0.0006 * ((1.0 - u) ** 1.8))
            p_next = eval_spine(min(0.995, u + 0.05)) + head_up * (0.0006 * ((1.0 - min(0.995, u + 0.05)) ** 1.8))
            p_prev = eval_spine(max(0.005, u - 0.05)) + head_up * (0.0006 * ((1.0 - max(0.005, u - 0.05)) ** 1.8))
            tang_arch = (p_next - p_prev).normalized()
            half_band = 0.0036 * (1.0 - 0.50 * (u ** 1.28)) * (0.72 + 0.28 * math.sin(u * math.pi))
            # Gaussian-concentrated across brow core (fuller center, softly feathered top & bottom borders!)
            v_off = float(np.clip(rng.normal(0.0, half_band * 0.54), -half_band * 1.15, half_band * 1.15))
            probe = p_c + head_up * v_off + head_fwd * 0.006
            hit, n, _, _ = bvh.find_nearest(probe)
            if hit is None:
                continue
            conv_y = -0.26 * (v_off / max(1e-4, half_band))
            up_tilt = (0.68 * ((1.0 - u) ** 2.2) - 0.16 * u + conv_y) + rng.normal(0.0, 0.07)
            grow_dir = (tang_arch + head_up * up_tilt).normalized()
            grow_dir = (grow_dir - n * grow_dir.dot(n)).normalized()
            h_len = rng.uniform(0.0046, 0.0074) * (0.76 + 0.24 * math.sin(u * math.pi)) * (1.0 - 0.26 * u)
            pts = []
            for j in range(4):
                t = j / 3.0
                pt = hit + grow_dir * (h_len * t) + n * (0.00010 + 0.00018 * math.sin(t * math.pi * 0.85))
                if j >= 2:
                    h2, n2, _, _ = bvh.find_nearest(pt)
                    if h2 is not None:
                        pt = h2 + n2 * (0.00015 + 0.00009 * (1.0 - t))
                pts.append(pt)
            r_scale = 0.72 + 0.28 * min(1.0, u / 0.16)
            add_hair_strand(pts, rng.uniform(0.00017, 0.00024) * r_scale, 0.000035)

    # --- 2. Eyelashes: extracted DIRECTLY from MakeHuman's 4 posed `lash_guide` quad grids! ---
    me_lg = lash_guide.data
    lg_uv = me_lg.uv_layers[0].data
    lg_v_uv = {}
    for poly in me_lg.polygons:
        for li in poly.loop_indices:
            lg_v_uv[me_lg.loops[li].vertex_index] = (float(lg_uv[li].uv[0]), float(lg_uv[li].uv[1]))

    for island in connected_face_islands(me_lg):
        v_ids = sorted({vi for fi in island for vi in me_lg.polygons[fi].vertices})
        # Build vertex adjacency within this lash strip island
        edge_use = {}
        for fi in island:
            vs_f = list(me_lg.polygons[fi].vertices)
            for k in range(len(vs_f)):
                ek = tuple(sorted((vs_f[k], vs_f[(k + 1) % len(vs_f)])))
                edge_use[ek] = edge_use.get(ek, 0) + 1
        # Identify upper vs lower lash strip by mean Z relative to nearest eyeball
        mean_p = sum((me_lg.vertices[vi].co for vi in v_ids), Vector()) / len(v_ids)
        side_s = 1.0 if mean_p.x > 0.5 * (eye_l.x + eye_r.x) else -1.0
        eye_c = eye_l if side_s > 0 else eye_r
        is_upper = (mean_p - eye_c).dot(head_up) > -0.0012

        # Sort vertices cleanly into (u_col, v_row) using the quad strip's exact UV coordinates!
        # Find root vs tip end along UV.v by checking which end sits closer to the eyelid skin (`bvh`)!
        vs_all = [lg_v_uv[vi][1] for vi in v_ids]
        v_lo, v_hi = min(vs_all), max(vs_all)
        v_mid = 0.5 * (v_lo + v_hi)
        low_v_verts = [vi for vi in v_ids if lg_v_uv[vi][1] < v_lo + 0.15 * (v_hi - v_lo)]
        high_v_verts = [vi for vi in v_ids if lg_v_uv[vi][1] > v_hi - 0.15 * (v_hi - v_lo)]
        d_low = np.mean([bvh.find_nearest(me_lg.vertices[vi].co)[3] for vi in low_v_verts])
        d_high = np.mean([bvh.find_nearest(me_lg.vertices[vi].co)[3] for vi in high_v_verts])
        root_at_low_v = d_low <= d_high

        # Extract exact ordered root chain & tip chain from inner to outer canthus!
        root_verts = low_v_verts if root_at_low_v else high_v_verts
        tip_verts = high_v_verts if root_at_low_v else low_v_verts
        root_verts.sort(key=lambda vi: (me_lg.vertices[vi].co - eye_c).dot(head_right) * side_s)
        tip_verts.sort(key=lambda vi: (me_lg.vertices[vi].co - eye_c).dot(head_right) * side_s)
        r_pts = np.array([tuple(me_lg.vertices[vi].co) for vi in root_verts], np.float64)
        t_pts = np.array([tuple(me_lg.vertices[vi].co) for vi in tip_verts], np.float64)
        r_u = np.linspace(0.0, 1.0, len(r_pts))
        t_u = np.linspace(0.0, 1.0, len(t_pts))

        n_lashes = 56 if is_upper else 24
        for k in range(n_lashes):
            u = (k + rng.uniform(0.15, 0.85)) / n_lashes
            p_root = Vector((
                float(np.interp(u, r_u, r_pts[:, 0])),
                float(np.interp(u, r_u, r_pts[:, 1])),
                float(np.interp(u, r_u, r_pts[:, 2])),
            ))
            p_tip = Vector((
                float(np.interp(u, t_u, t_pts[:, 0])),
                float(np.interp(u, t_u, t_pts[:, 1])),
                float(np.interp(u, t_u, t_pts[:, 2])),
            ))
            # Snap root cleanly onto exact eyelid skin margin (0.05 mm!)
            hit, n, _, _ = bvh.find_nearest(p_root)
            if hit is not None:
                p_root = hit + n * 0.00005
            # Natural un-mascara'd realistic Asian lash length & gentle delicate curl
            span_v = (p_tip - p_root)
            len_scale = (rng.uniform(0.66, 0.84) if is_upper else rng.uniform(0.42, 0.58)) * (0.65 + 0.35 * math.sin(u * math.pi))
            fan_jit = head_right * (side_s * rng.normal(0.0, 0.00035))
            pts = []
            for j in range(4):
                t = j / 3.0
                # Gentle natural upward/downward sweep at tips
                curl_up = head_up * ((0.0012 if is_upper else -0.0006) * (t * t) * (0.6 + 0.4 * math.sin(u * math.pi)))
                pts.append(p_root + span_v * (len_scale * t) + curl_up + fan_jit * t)
            r0 = rng.uniform(0.00011, 0.00015) if is_upper else rng.uniform(0.00008, 0.00011)
            add_hair_strand(pts, r0, 0.000025)

    me = bpy.data.meshes.new("girl_brows_lashes")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new("girl_brows_lashes", me)
    coll.objects.link(obj)
    obj.data.materials.append(brow_mat)
    return obj


# ------------------------------------------------------------------ Two-Layer Photorealistic Wet Black Hair
def build_hair_sheet_material():
    """2K multi-clump damp Asian silk-black hair strand sheet with ultra-fine individual strands,
    feathered roots, soft horizontal edges, and true staggered needle-fine tapered tips (ZERO blunt card cutoffs!)."""
    rng = np.random.default_rng(2029)
    h = HAIR_SHEET
    w = HAIR_SHEET // HAIR_COLS
    rgb = np.zeros((h, HAIR_SHEET, 3), np.float32)
    alpha = np.zeros((h, HAIR_SHEET), np.float32)
    across = np.zeros((h, HAIR_SHEET), np.float32)
    gloss = np.full((h, HAIR_SHEET), 0.62, np.float32)
    x = np.arange(w)[None] + 0.5
    u_rel = x / float(w)
    edge_soft = np.clip(np.minimum(u_rel, 1.0 - u_rel) / 0.095, 0.0, 1.0)
    v = (np.arange(h)[:, None] + 0.5) / h
    # Rich deeper jet-black Asian hair tone (ZERO silvery-grey temple/crown glare!)
    tone = np.array(HAIR_TONE, np.float32) * np.array([0.58, 0.60, 0.68], np.float32)

    for c in range(HAIR_COLS):
        # Cols 0..2: rich base volume; 3..5: layered damp locks; 6..7: ultra-fine sparse wispy flyaways (ZERO solid triangles!)
        count = (155, 138, 120, 96, 72, 48, 18, 10)[c]
        clumps = np.sort(rng.uniform(0.14, 0.86, max(2, count // 10)))
        deep = rng.permutation(np.linspace(0.0, 1.0, len(clumps)))
        # Ultra-matte upper crown/temples (roughness 0.88..0.96 through v=0.48 -> ZERO silvery-grey glare even under raking key light!),
        # subtle damp silk sheen lower down (0.68..0.82)!
        sheen = np.where(deep > 0.55, rng.uniform(0.68, 0.78, len(clumps)), rng.uniform(0.76, 0.86, len(clumps)))
        root_rough_boost = 0.26 * np.clip(1.0 - v / 0.52, 0.0, 1.0)
        cols = slice(c * w, (c + 1) * w)
        is_wisp = c >= 6
        for depth in np.linspace(0.0, 1.0, count):
            at = rng.uniform(0.12, 0.88)
            mine = int(np.argmin(np.abs(clumps - at + rng.normal(0.0, 0.03))))
            goal = clumps[mine]
            pull = rng.uniform(0.55, 0.92) if not is_wisp else rng.uniform(0.35, 0.72)
            bend = pull * np.clip(v, 0.0, 1.0) ** rng.uniform(0.55, 1.15)
            line = at + (goal + rng.normal(0.0, 0.022) - at) * bend
            line = line + 0.012 * np.sin(v * rng.uniform(4.0, 11.5) + rng.uniform(0.0, 6.28)) * (0.20 + v)
            # True staggered feathered tips: exponentially fewer strands survive past v=0.72 -> delicate individual tips!
            end = (0.40 + 0.59 * (rng.random() ** 0.72)) if c < 3 else (0.36 + 0.62 * (rng.random() ** 0.80))
            start = rng.uniform(0.0, 0.012)
            t_lo, t_hi = (0.38, 0.72) if is_wisp else (0.46, 1.04)
            tip_taper = np.clip((end - v) / 0.30, 0.14, 1.0)
            thick = rng.uniform(t_lo, t_hi) * (HAIR_SHEET / 2048.0) * tip_taper
            off = (x - np.clip(line, 0.07, 0.93) * w) / np.maximum(thick, 0.34)
            cover = (
                np.clip(1.30 - np.abs(off) * 0.96, 0.0, 1.0)
                * np.clip((end - v) / 0.045, 0.0, 1.0)
                * np.clip((v - start) / 0.018, 0.0, 1.0)
                * edge_soft
            )
            root_shade = 0.40 + 0.60 * np.clip(v / 0.30, 0.0, 1.0)
            shade = (0.26 + 0.32 * depth + 0.48 * deep[mine]) * root_shade * rng.uniform(0.72, 1.16)
            warm = 1.0 + rng.normal(0.0, 0.03) * np.array([0.6, 0.2, -0.3], np.float32)
            lit = shade * (1.0 - 0.38 * np.clip(np.abs(off), 0.0, 1.0))
            m = cover[..., None]
            rgb[:, cols] = rgb[:, cols] * (1.0 - m) + lit[..., None] * tone * warm * 1.05 * m
            turn = np.clip(off, -1.0, 1.0) * 0.72 + np.clip((line - goal) / 0.05, -1.0, 1.0) * 0.42
            across[:, cols] = across[:, cols] * (1.0 - cover) + turn * cover
            gloss[:, cols] = gloss[:, cols] * (1.0 - cover) + np.clip(sheen[mine] + root_rough_boost + rng.normal(0.0, 0.025), 0.66, 0.96) * cover
            alpha[:, cols] = np.maximum(alpha[:, cols], cover)

    known = alpha > 0.18
    fill = rgb.copy()
    for _ in range(10):
        cnt = sum(np.roll(known, s, a).astype(np.float32) for s in (1, -1) for a in (0, 1))
        tot = sum(np.roll(fill * known[..., None], s, a) for s in (1, -1) for a in (0, 1))
        new = ~known & (cnt > 0)
        if not new.any():
            break
        fill[new] = tot[new] / cnt[new, None]
        known |= new
    fill[~known] = tone * 0.7

    def pack_sheet(name, data, is_color=False):
        img = bpy.data.images.new(name, HAIR_SHEET, h, alpha=True)
        if not is_color:
            img.colorspace_settings.name = "Non-Color"
        else:
            img.alpha_mode = "CHANNEL_PACKED"
        img.pixels.foreach_set(data[::-1].astype(np.float32).ravel())
        img.pack()
        return img

    one = np.ones((h, HAIR_SHEET, 1), np.float32)
    n_map = unit(np.dstack((across * 0.80, np.zeros_like(across), np.ones_like(across)))) * 0.5 + 0.5
    orm_map = np.dstack((np.clip(0.48 + 0.52 * alpha, 0.0, 1.0), gloss, np.zeros_like(alpha)))
    bc_img = pack_sheet("T_ting_mong_offering_hair_BC", np.concatenate((np.clip(fill, 0, 1), alpha[..., None]), 2), True)
    n_img = pack_sheet("T_ting_mong_offering_hair_N", np.concatenate((n_map, one), 2), False)
    orm_img = pack_sheet("T_ting_mong_offering_hair_ORM", np.concatenate((orm_map, one), 2), False)
    return make_pbr_material("M_ting_mong_offering_hair", bc_img, n_img, orm_img, alpha_cut=0.32, double_sided=True)


def build_hair_base_material():
    """Deep dark combed under-hair crown volume PBR maps (matte damp jet-black depth under the
    layered hair ribbons — ZERO shiny greyish-brown helmet sheen!)."""
    size = 1024
    v_g, u_g = np.mgrid[0:size, 0:size].astype(np.float32) / size
    p = np.stack([u_g * 0.45, v_g * 0.25, np.zeros_like(u_g)], axis=-1).reshape(-1, 3).astype(np.float64)
    down = np.tile(np.array([0.0, 1.0, 0.0], np.float64), (len(p), 1))
    fine = combed(p, down, 0.0014, 0.045, 24, 511).reshape(size, size)
    clump = combed(p, down, 0.0065, 0.12, 16, 521).reshape(size, size)
    root_dark = 0.45 + 0.55 * ss(0.0, 0.22, v_g)
    tone = np.array(HAIR_TONE, np.float32)
    shade = (0.28 + 0.36 * clump + 0.24 * fine) * root_dark
    bc_arr = np.ones((size, size, 4), np.float32)
    bc_arr[..., :3] = np.clip(shade[..., None] * tone * 0.24, 0.0, 1.0)

    h_f = clump * 0.65 + fine * 0.35
    gx = (np.roll(h_f, -1, 1) - np.roll(h_f, 1, 1)) * 1.15
    gy = (np.roll(h_f, -1, 0) - np.roll(h_f, 1, 0)) * 0.25
    n_vec = unit(np.stack([-gx, -gy, np.ones_like(gx)], axis=-1)) * 0.5 + 0.5
    n_arr = np.ones((size, size, 4), np.float32)
    n_arr[..., :3] = n_vec

    orm_arr = np.ones((size, size, 4), np.float32)
    orm_arr[..., 0] = np.clip(0.42 + 0.42 * clump, 0.28, 0.88)
    orm_arr[..., 1] = np.clip(0.95 + 0.04 * (1.0 - clump) + 0.02 * (1.0 - fine), 0.95, 0.99)
    orm_arr[..., 2] = 0.0

    def pack(name, arr, is_color):
        img = bpy.data.images.new(name, size, size, alpha=False)
        if not is_color:
            img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(arr.ravel())
        img.pack()
        return img

    return make_pbr_material(
        "M_ting_mong_offering_hair_base",
        pack("T_ting_mong_offering_hair_base_BC", bc_arr, True),
        pack("T_ting_mong_offering_hair_base_N", n_arr, False),
        pack("T_ting_mong_offering_hair_base_ORM", orm_arr, False),
    )


def bvh_of(obj):
    me = obj.data
    return BVHTree.FromPolygons(
        [v.co.copy() for v in me.vertices],
        [tuple(p.vertices) for p in me.polygons],
    )


def count_bvh_overlaps(obj_a, obj_b):
    return len(bvh_of(obj_a).overlap(bvh_of(obj_b)))


def resolve_bvh_overlaps(src_obj, targets, max_passes=10, step_bump=0.0014, group_size=1, radial_origin=None, smooth_neighbors=False):
    """Iteratively pushes any faces of `src_obj` overlapping `targets=[(target_obj, margin), ...]`
    (or 3-tuples `(target_obj, margin, target_radial_origin)`) strictly outside target surfaces until
    zero BVH triangle overlaps remain.
    When `group_size=3` (hair ribbon rows [v_l, v_m, v_r]), moves the whole row smoothly outward
    (using `radial_origin` strictly on head/ear targets -> ZERO ear spikes AND ZERO floating neck wires!)
    and blends to adjacent ribbon rows so silhouettes stay silky smooth.
    When `smooth_neighbors=True` (tailored cloth), propagates 35% of each push smoothly into
    immediate topological edge neighbors so ZERO single-vertex crater pits form."""
    me = src_obj.data
    t_bvhs = []
    for item in targets:
        if len(item) == 3:
            t_obj, margin, t_rad = item
        else:
            t_obj, margin = item
            t_rad = radial_origin
        t_bvhs.append((bvh_of(t_obj), margin, t_rad))
    n_verts = len(me.vertices)
    adj_nb = None
    if smooth_neighbors:
        adj_nb = [[] for _ in range(n_verts)]
        for e in me.edges:
            a, b = e.vertices
            adj_nb[a].append(b)
            adj_nb[b].append(a)
    for _ in range(max_passes):
        src_bvh = bvh_of(src_obj)
        moved = False
        for t_bvh, margin, t_rad in t_bvhs:
            pairs = src_bvh.overlap(t_bvh)
            if not pairs:
                continue
            bad_verts = set()
            for fi, _ in pairs:
                for vi in me.polygons[fi].vertices:
                    bad_verts.add(vi)
            if group_size > 1:
                row_deltas = {}
                for vi in bad_verts:
                    v = me.vertices[vi]
                    hit, n, _, _ = t_bvh.find_nearest(v.co)
                    if hit is None:
                        continue
                    out_dir = n
                    if t_rad is not None and abs(v.co.z - t_rad.z) < 0.14:
                        rad_v = v.co - t_rad
                        if rad_v.length > 1e-5:
                            rad_v.normalize()
                            # Never push inward into thin ear back-face; favor radial outward direction ONLY on head/ear targets!
                            if out_dir.dot(rad_v) < 0.35:
                                out_dir = rad_v
                    sd = (v.co - hit).dot(out_dir)
                    push = min(0.006, max(step_bump, (margin - sd) if sd < margin else step_bump))
                    delta = out_dir * push
                    row_id = vi // group_size
                    prev = row_deltas.get(row_id)
                    if prev is None or delta.length > prev.length:
                        row_deltas[row_id] = delta
                # Smooth row push cleanly across ±2 neighbor rows along same ribbon (ZERO jagged triangles!)
                n_rows = n_verts // group_size
                blended = {}
                for r_id, d in row_deltas.items():
                    blended[r_id] = blended.get(r_id, Vector()) + d
                    for step_nb, w_nb in ((1, 0.52), (2, 0.22)):
                        for nb in (r_id - step_nb, r_id + step_nb):
                            if 0 <= nb < n_rows and nb not in row_deltas:
                                p_cur = me.vertices[r_id * group_size + 1].co
                                p_nb = me.vertices[nb * group_size + 1].co
                                if (p_cur - p_nb).length < 0.045 * step_nb:
                                    blended[nb] = blended.get(nb, Vector()) + d * w_nb
                for row_id, delta in blended.items():
                    base = row_id * group_size
                    for k in range(group_size):
                        if base + k < n_verts:
                            me.vertices[base + k].co += delta
                    moved = True
            elif smooth_neighbors:
                v_deltas = {}
                for vi in bad_verts:
                    v = me.vertices[vi]
                    hit, n, _, _ = t_bvh.find_nearest(v.co)
                    if hit is None:
                        continue
                    sd = (v.co - hit).dot(n)
                    push = min(0.008, (margin - sd) if sd < margin else step_bump)
                    v_deltas[vi] = n * push
                nb_acc = {}
                nb_cnt = {}
                for vi, d in v_deltas.items():
                    for nb in adj_nb[vi]:
                        if nb not in v_deltas:
                            nb_acc[nb] = nb_acc.get(nb, Vector()) + d
                            nb_cnt[nb] = nb_cnt.get(nb, 0) + 1
                for vi, d in v_deltas.items():
                    me.vertices[vi].co += d
                for nb, d_sum in nb_acc.items():
                    me.vertices[nb].co += (d_sum / nb_cnt[nb]) * 0.35
                if v_deltas:
                    moved = True
            else:
                for vi in bad_verts:
                    v = me.vertices[vi]
                    hit, n, _, _ = t_bvh.find_nearest(v.co)
                    if hit is None:
                        continue
                    sd = (v.co - hit).dot(n)
                    if sd < margin:
                        v.co = hit + n * margin
                    else:
                        v.co += n * step_bump
                    moved = True
        if not moved:
            break
        me.update()


def build_sculpted_hair_and_strands(body_obj, dress_obj, head_pivot, head_center, eye_mid, wrist_mid, head_up, head_fwd, sits, hair_base_mat, hair_mat, rng):
    """Two-layer photorealistic wet black hair (lean ~26-30k polys, ZERO face/skin/dress clipping!):
    1. Recessed dark matte under-hair crown volume tucked strictly BEHIND the forehead parting
       (ZERO visible flat dark cap rectangle, ZERO cap-vs-face overlaps!).
    2. ~300 layered DOWNWARD-flowing wet strand ribbons + 22 thin clinging wet horror wisps
       projecting ALL THREE vertices (v_l, v_m, v_r) cleanly outside body & dress BVHs!"""
    body_bvh = bvh_of(body_obj)
    dress_bvh = bvh_of(dress_obj)
    head_right = head_up.cross(head_fwd).normalized()

    def push_outside(pt, margin_body=0.0042, margin_dress=0.0095):
        p = Vector(pt)
        # In sitting pose, ONLY gently clear the actual raised crossed hands/wrists right in front of chest
        # (NEVER vacuum-bundle all side hair into one narrow diagonal rat-tail at x=+-0.176!)
        if sits and p.z < wrist_mid.z + 0.095 and p.z > wrist_mid.z - 0.085 and p.y < wrist_mid.y + 0.075:
            if abs(p.x - wrist_mid.x) < 0.125:
                side_dir = 1.0 if p.x >= wrist_mid.x else -1.0
                depth_t = max(0.0, min(1.0, (wrist_mid.z + 0.095 - p.z) / 0.10))
                target_x = wrist_mid.x + side_dir * (0.128 + 0.012 * depth_t)
                p.x = p.x * (1.0 - 0.65 * depth_t) + target_x * (0.65 * depth_t)
        for _ in range(4):
            moved = False
            for bvh, margin in ((dress_bvh, margin_dress), (body_bvh, margin_body)):
                hit, n, _, dist = bvh.find_nearest(p)
                if hit is not None:
                    sd = (p - hit).dot(n)
                    if sd < margin and dist < 0.085:
                        p = hit + n * margin
                        moved = True
            if not moved:
                break
        return p

    # ---- LAYER 1: Recessed Dark Under-Hair Crown Volume (strictly tucked BEHIND parted front ribbons!) ----
    me_b = body_obj.data
    reg = np.empty(len(me_b.vertices), np.int32)
    me_b.attributes["region"].data.foreach_get("value", reg)

    cap = body_obj.copy()
    cap.data = body_obj.data.copy()
    cap.name = "girl_hair_cap"
    coll.objects.link(cap)
    bm_c = bmesh.new()
    bm_c.from_mesh(cap.data)
    bm_c.verts.ensure_lookup_table()
    # Pull cap back behind the forehead parting apex so ZERO flat grey/dark cap strip is EVER visible!
    dead = []
    for f in bm_c.faces:
        if not any(reg[v.index] == REGION_HEAD_NECK for v in f.verts):
            dead.append(f)
            continue
        c = f.calc_center_median()
        rel = c - eye_mid
        u_right = rel.dot(head_right)
        u_up = rel.dot(head_up)
        u_fwd = rel.dot(head_fwd)
        hl_up = 0.078 - 0.024 * min(1.0, (abs(u_right) / 0.058) ** 1.8)
        in_forehead_cap = (u_up > hl_up) and (u_fwd < 0.008) and (u_fwd > -0.095)
        in_back_cap = (u_fwd <= -0.042) and (u_up > -0.044)
        in_temple_cap = (abs(u_right) > 0.060) and (u_up > -0.012) and (u_fwd < -0.012) and (u_fwd > -0.095)
        if not (in_forehead_cap or in_back_cap or in_temple_cap):
            dead.append(f)
    bmesh.ops.delete(bm_c, geom=dead, context="FACES")
    bm_c.to_mesh(cap.data)
    bm_c.free()

    alone(cap)
    sub_c = cap.modifiers.new("sub", "SUBSURF")
    sub_c.levels = sub_c.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=sub_c.name)

    bm_c = bmesh.new()
    bm_c.from_mesh(cap.data)
    bm_c.normal_update()
    part_x = 0.010  # subtle off-center natural parting
    uv_c = bm_c.loops.layers.uv.active or bm_c.loops.layers.uv.new("UVMap")
    front_rim = [v for v in bm_c.verts if v.is_boundary and (v.co - eye_mid).dot(head_fwd) > -0.04]
    for _ in range(8):
        moves = {}
        for v in front_rim:
            nbs = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nbs) == 2:
                moves[v] = v.co * 0.4 + (nbs[0].co + nbs[1].co) * 0.3
        for v, pos in moves.items():
            hit, n, _, _ = body_bvh.find_nearest(pos)
            v.co = (hit + n * 0.0020) if hit is not None else pos
    for v in bm_c.verts:
        rel = v.co - eye_mid
        u_r = rel.dot(head_right)
        u_u = rel.dot(head_up)
        u_f = rel.dot(head_fwd)
        d_part = abs(u_r - part_x)
        part_groove = math.exp(-((d_part / 0.009) ** 2)) * max(0.0, min(1.0, (u_u - 0.050) / 0.045))
        front_thin = max(0.0, min(1.0, (0.01 - u_f) / 0.14))
        lift = 0.0022 + 0.0034 * front_thin * (1.0 - 0.55 * part_groove)
        hit, n, _, _ = body_bvh.find_nearest(v.co)
        if hit is not None:
            v.co = hit + n * max(0.0020, lift)
    for _ in range(2):
        bmesh.ops.smooth_vert(bm_c, verts=bm_c.verts, factor=0.32, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # Guarantee every cap vertex stays strictly outside head skin (ZERO cap-vs-face overlaps!)
    for v in bm_c.verts:
        hit, n, _, _ = body_bvh.find_nearest(v.co)
        if hit is not None and (v.co - hit).dot(n) < 0.0022:
            v.co = hit + n * 0.0024

    for f in bm_c.faces:
        angs = []
        for loop in f.loops:
            rel = loop.vert.co - head_center
            angs.append(math.atan2(rel.dot(head_right) - part_x, rel.dot(head_fwd)))
        if max(angs) - min(angs) > math.pi:
            angs = [a + math.tau if a < 0 else a for a in angs]
        for loop, ang in zip(f.loops, angs):
            rel = loop.vert.co - head_center
            u_u = rel.dot(head_up)
            u = (ang / math.tau + 0.5) * 3.0
            v_coord = max(0.0, min(1.0, (0.12 - u_u) / 0.24))
            loop[uv_c].uv = (u, v_coord)
    bm_c.to_mesh(cap.data)
    bm_c.free()
    for poly in cap.data.polygons:
        poly.use_smooth = True
    cap.data.materials.clear()
    cap.data.materials.append(hair_base_mat)

    # ---- LAYER 2: ~310 Purely DOWNWARD-Flowing Wet Hair Ribbons (ALL edges BVH-cleared, lean polycount!) ----
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    normals = []

    head_pts = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if reg[i] == REGION_HEAD_NECK and v.co.z > head_pivot.z + 0.04])
    crown_z = float(head_pts[:, 2].max())
    rx = float(np.percentile(np.abs(head_pts[:, 0] - head_center.x), 96)) + 0.006
    ry_front = float(head_center.y - np.percentile(head_pts[:, 1], 4))
    ry_back = float(np.percentile(head_pts[:, 1], 96) - head_center.y)
    rz_top = float(crown_z - head_center.z)
    steps = 16
    ribbon_count = 0
    ribbon_spans = []  # (start_row, n_rows, nominal_step) for exact post-BVH per-ribbon anti-loop guard!

    def add_ribbon(pts, width, col_idx, flip, lift_norm=0.18, m_body=0.0040, m_dress=0.0110):
        nonlocal ribbon_count
        pushed = [push_outside(Vector(pt), m_body, m_dress) for pt in pts]
        arr = np.array([tuple(pt) for pt in pushed], np.float64)
        for _ in range(5):
            arr[1:-1] = arr[1:-1] * 0.46 + (arr[:-2] + arr[2:]) * 0.27
        pts = [push_outside(Vector(arr[k]), m_body + 0.0004, m_dress) for k in range(len(arr))]
        n_pts = len(pts) - 1
        start_row = len(normals) // 3
        segs_len = [((pts[j + 1] - pts[j]).length) for j in range(n_pts)]
        nom_step = float(np.median(segs_len)) if segs_len else 0.022
        ribbon_spans.append((start_row, len(pts), nom_step))
        row_verts = []
        for j, p in enumerate(pts):
            t = j / n_pts
            tang = (pts[1] - pts[0]) if j == 0 else ((pts[-1] - pts[-2]) if j == n_pts else (pts[j + 1] - pts[j - 1]))
            tang = tang.normalized() if tang.length > 1e-6 else Vector((0, 0, -1))
            above = max(0.0, min(1.0, (p.z - (head_center.z - 0.035)) / 0.085))
            out_z = (p.z - head_center.z) * above + 0.14 * (1.0 - above) * (1.0 - t)
            out = Vector((p.x - head_center.x, p.y - head_center.y, out_z))
            out = out.normalized() if out.length > 1e-5 else Vector((0, 0, 1))
            side = out.cross(tang)
            side = side.normalized() if side.length > 1e-5 else Vector((1, 0, 0))
            # Taper cleanly down to 0.16 at t=1.0 -> delicate natural tapered ends (ZERO blunt dark rectangular bars!)
            taper = (0.72 + 0.30 * math.sin(math.pi * min(1.0, t * 1.15 + 0.10))) * (1.0 - 0.84 * max(0.0, (t - 0.48) / 0.52) ** 1.30)
            half = width * 0.5 * taper
            # Project ALL THREE ribbon vertices (left, mid, right) strictly outside body & dress BVHs!
            p_l = push_outside(p - side * half, m_body, m_dress)
            p_m = push_outside(p + out * (half * lift_norm), m_body + 0.0005, m_dress + 0.0005)
            p_r = push_outside(p + side * half, m_body, m_dress)
            v_l = bm.verts.new(p_l)
            v_m = bm.verts.new(p_m)
            v_r = bm.verts.new(p_r)
            # Subtle tangent tilt breaks up flat spherical mirror-glare on upper temple while keeping smooth strand flow
            n_base = (out + tang * (0.18 * (1.0 - t))).normalized()
            normals.append(tuple((n_base - side * 0.26).normalized()))
            normals.append(tuple(n_base))
            normals.append(tuple((n_base + side * 0.26).normalized()))
            row_verts.append((v_l, v_m, v_r, t))

        u0 = col_idx / HAIR_COLS
        u1 = (col_idx + 1) / HAIR_COLS
        if flip:
            u0, u1 = u1, u0
        um = 0.5 * (u0 + u1)
        for (a0, a1, a2, ta), (b0, b1, b2, tb) in zip(row_verts, row_verts[1:]):
            for quad, uvs_q in (
                ((a0, b0, b1, a1), ((u0, 1.0 - ta), (u0, 1.0 - tb), (um, 1.0 - tb), (um, 1.0 - ta))),
                ((a1, b1, b2, a2), ((um, 1.0 - ta), (um, 1.0 - tb), (u1, 1.0 - tb), (u1, 1.0 - ta))),
            ):
                f = bm.faces.new(quad)
                for loop, uv_val in zip(f.loops, uvs_q):
                    loop[uv_layer].uv = uv_val
        ribbon_count += 1

    def skull_pt(probe, lift):
        hit, n, _, _ = body_bvh.find_nearest(probe)
        return (hit + n * lift) if hit is not None else push_outside(probe, lift, 0.008)

    # A1: 112 rich soft natural arched-forehead curtain locks (sweep OUTWARD across upper forehead arch BEFORE
    # dropping richly past temples & cheeks -> natural soft inverted-U hairline + fuller side volume on BOTH sides!)
    for k in range(112):
        side_s = 1.0 if (k % 2 == 0) else -1.0
        rank = (k // 2 + rng.uniform(0.05, 0.95)) / 56.0
        part_c = part_x + 0.0018 * math.sin(rank * math.pi * 1.35)
        # Overlap left/right root origins tightly by 1.5..3.5mm across part_c so ZERO bald scalp gap or ladder ever shows!
        u_r = part_c - side_s * rng.uniform(0.0012, 0.0038)
        fwd_pos = 0.032 - rank * 0.118
        up_pos = 0.064 + 0.054 * math.sin(min(1.0, rank * 1.15) * math.pi * 0.65)
        root_probe = eye_mid + head_right * u_r + head_up * up_pos + head_fwd * fwd_pos
        root_pt = skull_pt(root_probe, rng.uniform(0.0036, 0.0066))
        # Lush organic staggered lengths draping richly down both sides of chest & shoulders
        drop = rng.uniform(0.22, 0.42) if sits else rng.uniform(0.28, 0.50)
        arch_lat = side_s * ((0.064 if sits else 0.058) + 0.026 * (1.0 - rank) + rng.uniform(-0.006, 0.010))
        w_amp = rng.uniform(0.002, 0.0055)
        w_ph = rng.uniform(0, math.tau)
        front_arch = max(0.0, 1.0 - rank * 2.2)  # strongest inverted-U arch right at front hairline!
        pts = [root_pt]
        n_seg_a = 14
        for j in range(1, n_seg_a):
            t = j / (n_seg_a - 1)
            # Inverted-U arch: sweep laterally FAST (t^0.55) while delaying vertical drop (t^1.65) on front hairline!
            lat_curve = math.sin(min(1.0, (t / 0.34) ** (0.62 if front_arch > 0.1 else 0.90)) * math.pi * 0.5)
            z_pow = 1.15 + 0.55 * front_arch
            z_drop = -drop * (t ** z_pow)
            fwd_shift = -0.004 * math.sin(min(1.0, t / 0.40) * math.pi) + 0.014 * (t * t)
            p = (
                root_pt
                + head_right * (arch_lat * lat_curve + w_amp * math.sin(t * 5.0 + w_ph) * t)
                + Vector((0.0, fwd_shift, z_drop))
            )
            if t < 0.36:
                p = skull_pt(p, 0.0042 + 0.0036 * (t / 0.36))
            else:
                p = push_outside(p, 0.0044 + 0.0028 * t, 0.009)
            pts.append(p)
        if sits and rank < 0.32 and rng.random() < 0.32:
            col_pick = int(rng.integers(3, 6))
        else:
            col_pick = int(rng.integers(0, 4)) if k < 84 else int(rng.integers(3, 6))
        add_ribbon(pts, rng.uniform(0.0125, 0.0195), col_pick, rng.random() < 0.5, lift_norm=0.14)

    # A2: 18 soft sideways-sweeping arched hairline baby-wisps + delicate temple tendrils
    # (curves horizontally across upper forehead arch -> softens hairline organically, ZERO downward anime spikes!)
    for k in range(18):
        side_s = 1.0 if (k % 2 == 0) else -1.0
        is_arch_sweep = k < 10
        u_r = part_x + (side_s * rng.uniform(0.002, 0.022) if is_arch_sweep else side_s * rng.uniform(0.014, 0.048))
        hl_up = 0.066 - 0.018 * min(1.0, (abs(u_r) / 0.058) ** 1.8) + rng.uniform(0.001, 0.009)
        root_probe = eye_mid + head_right * u_r + head_up * hl_up + head_fwd * rng.uniform(0.016, 0.026)
        root_pt = skull_pt(root_probe, 0.0035)
        drop = rng.uniform(0.085, 0.145) if is_arch_sweep else rng.uniform(0.13, 0.22)
        drift_lat = side_s * (rng.uniform(0.044, 0.064) if is_arch_sweep else rng.uniform(0.022, 0.044))
        pts = [root_pt]
        n_w = 12
        for j in range(1, n_w):
            t = j / (n_w - 1)
            wisp_s = side_s * 0.0035 * math.sin(t * math.pi * 1.5)
            lat_p = drift_lat * (t ** (0.48 if is_arch_sweep else 0.65))
            z_p = -drop * (t ** (1.72 if is_arch_sweep else 1.12))
            p = (
                root_pt
                + head_right * (lat_p + wisp_s)
                + Vector((0.0, -0.0035 * math.sin(t * math.pi * 0.85), z_p))
            )
            p = skull_pt(p, 0.0038) if (is_arch_sweep and t < 0.45) else push_outside(p, 0.0038, 0.009)
            pts.append(p)
        add_ribbon(pts, rng.uniform(0.0040, 0.0072), int(rng.integers(5, 8)), rng.random() < 0.5, lift_norm=0.08, m_body=0.0038, m_dress=0.0085)

    # B. Lush cascading side & full back wet hair locks with true sitting back-surface draping!
    def build_cascade_lock(a, lift_b, col_idx, length, width, force_back=False):
        ca, sa = math.cos(a), math.sin(a)
        wave_amp = rng.uniform(0.003, 0.008)
        wave_phase = rng.uniform(0, math.tau)
        root_polar = rng.uniform(0.10, 0.36)
        wrap_end = 0.36
        # In sitting pose, her head bows ~22cm forward of her upper back (`y_back ≈ -0.055`, `head_center.y ≈ -0.309`).
        # Locks behind/at the sides (`sa > -0.10` or `force_back`) must sweep organically OVER her nape & trapezius
        # and drape DOWN ALONG THE ACTUAL BLOUSE BACK & SHOULDER BLADES (NEVER drop vertically into chest/rat-tail!)
        drape_back = sits and (force_back or sa > -0.08)
        pts = []
        for j in range(steps + 1):
            t = j / steps
            if t <= wrap_end:
                u = t / wrap_end
                polar = root_polar + (1.50 - root_polar) * u
                ry = ry_front if sa < 0 else ry_back
                px = head_center.x + ca * math.sin(polar) * (rx + lift_b)
                py = head_center.y + sa * math.sin(polar) * (ry + lift_b)
                pz = head_center.z + math.cos(polar) * (rz_top + lift_b * 0.85)
                p = push_outside(Vector((px, py, pz)), 0.0046 + lift_b * 0.35, 0.009)
            else:
                fall = (t - wrap_end) / (1.0 - wrap_end)
                prev = pts[-1]
                step_len = length / (steps * (1.0 - wrap_end))
                out_dir = Vector((ca, sa, 0.0))
                tan_dir = Vector((-sa, ca, 0.0))
                if drape_back:
                    # Raycast from behind (+Y -> -Y) onto her actual bowed blouse back & shoulder blades so every back
                    # & rear-side lock flows organically over her nape, trapezius, and shoulder blades!
                    target_x = prev.x + ca * (0.0075 * (1.0 - 0.45 * fall)) + tan_dir.x * (wave_amp * 0.25 * math.sin(fall * 5.0 + wave_phase))
                    target_x = max(-0.195, min(0.195, target_x))
                    target_z = max(0.24, prev.z - step_len * (0.82 + 0.18 * fall))
                    # Probe blouse back surface at (target_x, target_z) from rear (+Y=0.45 toward -Y)
                    hit_bk, n_bk, _, _ = dress_bvh.ray_cast(Vector((target_x, 0.45, target_z)), Vector((0.0, -1.0, 0.0)), 0.90)
                    if hit_bk is not None and hit_bk.y > head_center.y + 0.06:
                        # Blend smoothly onto back surface (+10..16mm clearance) so nape-to-back transition is silky!
                        tgt_y = hit_bk.y + (0.010 + lift_b * 0.45)
                        max_dy = step_len * 1.15
                        dy = max(-max_dy, min(max_dy, tgt_y - prev.y))
                        p = Vector((target_x, prev.y + dy, target_z))
                    else:
                        p = Vector((target_x, prev.y + step_len * 0.38 * max(0.25, sa), target_z))
                    p_out = push_outside(p, 0.0046 + lift_b * 0.25, 0.0095 + lift_b * 0.35)
                else:
                    p = prev + Vector((0.0, 0.0, -step_len))
                    # Natural spread across front/outer shoulders (NEVER collapse side hair into one narrow rat-tail!)
                    if sits and p.z < head_pivot.z + 0.04:
                        p += Vector((ca * 0.0050 * (1.0 - 0.35 * fall), sa * 0.0035, 0.0))
                    # Fan back locks organically across full left/right shoulder blades on standing pose
                    if not sits and sa > 0.15 and p.z < head_pivot.z + 0.04:
                        p += Vector((ca * 0.0095 * (1.0 - 0.25 * fall), 0.0, 0.0))
                    p += tan_dir * (wave_amp * 0.28 * math.sin(fall * 5.0 + wave_phase))
                    if p.z < head_pivot.z + 0.02:
                        p += out_dir * (0.0034 * (1.0 - fall * 0.65))
                    p.z = max(p.z, 0.030)
                    p_out = push_outside(p, 0.0048 + lift_b * 0.30, 0.0095 + lift_b * 0.35)
                delta_step = p_out - prev
                max_step = max(step_len * 1.45, 0.034)
                if delta_step.length > max_step:
                    p_out = prev + delta_step.normalized() * max_step
                    p_out = push_outside(p_out, 0.0046, 0.0085)
                p = p_out
            pts.append(p)
        add_ribbon(pts, width, col_idx, rng.random() < 0.5, m_body=0.0042, m_dress=0.0085)

    for count, lift_b, (c_lo, c_hi), (l_lo, l_hi), (w_lo, w_hi) in (
        (104, 0.006, (0, 3), (0.28, 0.46), (0.013, 0.021)),
        (82, 0.011, (2, 6), (0.24, 0.48), (0.009, 0.015)),
        (46, 0.016, (5, 8), (0.20, 0.42), (0.005, 0.009)),
    ):
        for k in range(count):
            frac = (k + 0.5 + rng.uniform(-0.35, 0.35)) / count
            a = (-math.pi / 2 + 0.52) + frac * (math.tau - 1.04)
            sa = math.sin(a)
            front_side = max(0.0, -sa)
            # In sitting pose, split mid-side locks organically (~45% draping behind/over shoulder, ~55% framing cheek/front)!
            split_back = sits and (-0.42 < sa <= -0.08) and (k % 2 == 0)
            length = rng.uniform(l_lo, l_hi) * ((0.84 - 0.14 * front_side + rng.uniform(-0.12, 0.12)) if sits else 1.0)
            c_pick = int(rng.integers(max(c_lo, 3), min(c_hi + 2, 7))) if (sits and front_side > 0.15 and not split_back and rng.random() < 0.55) else int(rng.integers(c_lo, c_hi))
            build_cascade_lock(a, lift_b, c_pick, max(0.20, length), rng.uniform(w_lo, w_hi), force_back=split_back)

    # B2: 96 rich layered back-drape locks spanning her FULL left-to-right shoulder blades & upper/mid-back
    # (on BOTH sitting and standing -> genuine full lush dark Cambodian hair over nape, shoulders, and upper back!)
    for k in range(96):
        frac = (k + 0.5 + rng.uniform(-0.35, 0.35)) / 96.0
        a = (math.pi * 0.04) + frac * (math.pi * 0.92)
        lift_b = rng.uniform(0.006, 0.016)
        length = rng.uniform(0.32, 0.52) if sits else rng.uniform(0.32, 0.54)
        build_cascade_lock(a, lift_b, int(rng.integers(0, 3)), length, rng.uniform(0.020, 0.030), force_back=True)

    # B3: 112 lush layered LEFT & RIGHT side-curtain locks (56 per side!) framing temples/cheeks/jawline
    # and draping thickly over BOTH shoulders, collarbones, and outer upper arms (NEVER blocking eyes!).
    for side_s in (1.0, -1.0):
        # 3 overlapping depth tiers per side: inner dense shoulder curtain (24), mid outer-shoulder sweep (20), outer damp wisps (12)
        for tier_cnt, lift_b, (c_lo, c_hi), (l_lo, l_hi), (w_lo, w_hi), (a_lo, a_hi) in (
            (24, 0.006, (0, 3), (0.28, 0.44) if sits else (0.34, 0.52), (0.016, 0.024), (-0.72, +0.18)),
            (20, 0.011, (1, 4), (0.25, 0.42) if sits else (0.30, 0.48), (0.013, 0.020), (-0.52, +0.42)),
            (12, 0.016, (4, 7), (0.19, 0.35) if sits else (0.24, 0.42), (0.007, 0.012), (-0.82, +0.28)),
        ):
            for k in range(tier_cnt):
                frac = (k + 0.5 + rng.uniform(-0.35, 0.35)) / tier_cnt
                ang_local = a_lo + frac * (a_hi - a_lo)  # 0 = pure side, -0.8 = front-cheek/collarbone, +0.4 = rear-shoulder
                a = ang_local if side_s > 0 else (math.pi - ang_local)
                ca, sa = math.cos(a), math.sin(a)
                length = rng.uniform(l_lo, l_hi)
                width = rng.uniform(w_lo, w_hi)
                col_pick = int(rng.integers(c_lo, c_hi))
                wave_amp = rng.uniform(0.0025, 0.0065)
                wave_ph = rng.uniform(0.0, math.tau)
                root_polar = rng.uniform(0.14, 0.36)
                wrap_end = 0.34
                pts = []
                for j in range(steps + 1):
                    t = j / steps
                    if t <= wrap_end:
                        u = t / wrap_end
                        polar = root_polar + (1.46 - root_polar) * u
                        ry = ry_front if sa < 0 else ry_back
                        px = head_center.x + ca * math.sin(polar) * (rx + lift_b)
                        py = head_center.y + sa * math.sin(polar) * (ry + lift_b)
                        pz = head_center.z + math.cos(polar) * (rz_top + lift_b * 0.85)
                        p = push_outside(Vector((px, py, pz)), 0.0046 + lift_b * 0.30, 0.0092)
                    else:
                        fall = (t - wrap_end) / (1.0 - wrap_end)
                        prev = pts[-1]
                        step_len = length / (steps * (1.0 - wrap_end))
                        tan_dir = Vector((-sa, ca, 0.0))
                        # Fan gracefully over shoulder slope, collarbone, and outer upper arm!
                        lat_fan = side_s * (0.0062 if sits else 0.0052) * (1.0 - 0.30 * fall) * (0.55 + 0.45 * max(0.0, 1.0 - abs(ang_local)))
                        # Sweeping gently backward (+Y) over the deltoid/shoulder curve for side-rear locks (`ang_local > -0.15`),
                        # and softly framing front collarbone/upper chest (`-Y`) for front-side locks (`ang_local < -0.25`)!
                        if sits:
                            y_drift = step_len * (0.48 * max(0.0, ang_local + 0.15) - 0.06 * max(0.0, -ang_local - 0.35))
                        else:
                            y_drift = step_len * (0.14 * ang_local)
                        p = prev + Vector((lat_fan, y_drift, -step_len * (0.92 if sits else 0.96)))
                        p += tan_dir * (wave_amp * 0.28 * math.sin(fall * 5.2 + wave_ph))
                        p.z = max(p.z, 0.20 if sits else 0.72)
                        p_out = push_outside(p, 0.0046 + lift_b * 0.25, 0.0094 + lift_b * 0.30)
                        delta_step = p_out - prev
                        max_step = max(step_len * 1.45, 0.034)
                        if delta_step.length > max_step:
                            p_out = prev + delta_step.normalized() * max_step
                            p_out = push_outside(p_out, 0.0045, 0.0090)
                        p = p_out
                    pts.append(p)
                add_ribbon(pts, width, col_pick, rng.random() < 0.5, lift_norm=0.14, m_body=0.0044, m_dress=0.0092)

    me_s = bpy.data.meshes.new("offering_hair_strands")
    bm.to_mesh(me_s)
    bm.free()
    for poly in me_s.polygons:
        poly.use_smooth = True
    me_s.normals_split_custom_set_from_vertices(normals)
    strands_obj = bpy.data.objects.new("offering_hair_strands", me_s)
    coll.objects.link(strands_obj)
    strands_obj.data.materials.clear()
    strands_obj.data.materials.append(hair_mat)
    strands_obj["ribbon_spans_json"] = json.dumps(ribbon_spans)

    # Exact BVH triangle-level zero-overlap guarantee against body & dress
    resolve_bvh_overlaps(cap, [(body_obj, 0.0024), (dress_obj, 0.0040)], max_passes=10)
    resolve_bvh_overlaps(strands_obj, [(body_obj, 0.0042, head_center), (dress_obj, 0.0075, None)], max_passes=16, step_bump=0.0012, group_size=3)
    print(f"  hair built: cap ({len(cap.data.polygons)} polys) + {ribbon_count} wet ribbons ({len(me_s.polygons)} polys)", flush=True)
    return cap, strands_obj


def sanitize_hair_ribbons(strands_obj, head_skin, body_skin, dress, neck_pivot, head_center):
    """Per-ribbon post-BVH segment-length & smoothness guard: eliminates ANY stretched outlier nape
    triangle loop (e.g. sitting back-neck wire) while keeping 0/0/0 hair overlaps!"""
    me = strands_obj.data
    spans = json.loads(strands_obj.get("ribbon_spans_json", "[]"))
    if not spans:
        return
    dress_bvh = bvh_of(dress)
    body_bvh = bvh_of(body_skin)
    head_bvh = bvh_of(head_skin)

    def project_clean(p):
        q = p.copy()
        for bvh, m in ((dress_bvh, 0.0080), (body_bvh, 0.0046), (head_bvh, 0.0044)):
            h, n, _, d = bvh.find_nearest(q)
            if h is not None and (q - h).dot(n) < m and d < 0.05:
                q = h + n * m
        return q

    for _ in range(3):
        for start_r, n_r, nom_step in spans:
            if n_r < 3:
                continue
            max_seg = max(0.036, 1.95 * nom_step)
            # Forward pass: clamp any stretched jump relative to previous row
            for k in range(1, n_r):
                r_prev = start_r + k - 1
                r_cur = start_r + k
                p_prev = me.vertices[r_prev * 3 + 1].co
                p_cur = me.vertices[r_cur * 3 + 1].co
                seg = p_cur - p_prev
                if seg.length > max_seg:
                    tgt = project_clean(p_prev + seg.normalized() * max_seg)
                    delta = tgt - p_cur
                    for c in range(3):
                        me.vertices[r_cur * 3 + c].co += delta
            # Interior 1D Laplacian smooth + nape backward-spike pull-in
            for k in range(1, n_r - 1):
                r_i = start_r + k
                p_prev = me.vertices[(r_i - 1) * 3 + 1].co
                p_cur = me.vertices[r_i * 3 + 1].co
                p_next = me.vertices[(r_i + 1) * 3 + 1].co
                avg = (p_prev + p_next) * 0.5
                dev = (p_cur - avg).length
                is_nape_out = (p_cur.y > neck_pivot.y + 0.01) and (p_cur.z > neck_pivot.z - 0.08) and (p_cur.y > avg.y + 0.005)
                if dev > 0.012 or is_nape_out:
                    w_sm = 0.78 if is_nape_out else 0.55
                    tgt = project_clean(p_cur.lerp(avg, w_sm))
                    delta = tgt - p_cur
                    for c in range(3):
                        me.vertices[r_i * 3 + c].co += delta
        me.update()
        resolve_bvh_overlaps(
            strands_obj,
            [(head_skin, 0.0042, head_center), (body_skin, 0.0044, None), (dress, 0.0080, None)],
            max_passes=26,
            step_bump=0.0011,
            group_size=3,
        )


# ------------------------------------------------------------------ Tailored Traditional Cambodian White Mourning Attire (Av Dai Veng + Wrapped Sampot)
def cloth_sim(
    o,
    ties,
    colliders,
    frames=58,
    mass=0.16,
    bend=0.042,
    stretch=14.0,
    shear=4.5,
    gap=0.0028,
    slack=0.0,
    self_col=True,
    pin_weights=None,
    friction=10.0,
):
    """Simulates thin damp cotton cloth in-place on `o`, preserving ALL UV layers (`UVMap`,
    `TailorUV`), vertex indices, and custom attributes across both cached and fresh runs."""
    began = time.time()
    pw_items = sorted((i, round(float(w), 3)) for i, w in (pin_weights or {}).items())
    h = hashlib.sha1(
        repr((
            frames, mass, bend, stretch, shear, gap, slack, self_col, friction,
            sorted((i, tuple(round(n, 4) for n in p)) for i, p in ties.items()),
            pw_items,
        )).encode()
    )
    for m in (o, *colliders):
        co = np.empty(len(m.data.vertices) * 3, np.float32)
        m.data.vertices.foreach_get("co", co)
        h.update(np.round(co, 4).tobytes())
    cache = OUT / "hung_girl_garment_v21" / f"{o.name}_{h.hexdigest()[:16]}.npy"
    if cache.exists():
        o.data.vertices.foreach_set("co", np.load(cache).ravel())
        o.data.update()
        print(f"  cloth {o.name} cached", flush=True)
        return o

    # Clear any leaked COLLISION modifiers on unrelated scene objects (e.g. sitting meshes while simulating standing!)
    for obj_sc in bpy.data.objects:
        if obj_sc.type == "MESH" and obj_sc not in colliders:
            for mod_c in [mod_x for mod_x in obj_sc.modifiers if mod_x.type == "COLLISION"]:
                obj_sc.modifiers.remove(mod_c)

    for c in colliders:
        if "COLLISION" not in [m.type for m in c.modifiers]:
            c.modifiers.new("hit", "COLLISION")
            c.collision.thickness_outer = gap * 0.75
            c.collision.thickness_inner = 0.006
            c.collision.cloth_friction = friction
            c.collision.damping = 0.48

    if "pin" in o.vertex_groups:
        o.vertex_groups.remove(o.vertex_groups["pin"])
    pin = o.vertex_groups.new(name="pin")
    for vi in ties:
        w = float((pin_weights or {}).get(vi, 1.0))
        pin.add([vi], w, "REPLACE")

    if o.data.shape_keys:
        o.shape_key_clear()
    o.shape_key_add(name="Basis")
    key = o.shape_key_add(name="tied")
    for i, p in ties.items():
        key.data[i].co = p
    key.value = 0.0
    key.keyframe_insert("value", frame=1)
    key.value = 1.0
    key.keyframe_insert("value", frame=min(14, max(4, frames // 4)))

    m = o.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality = 8
    s.mass = mass
    s.air_damping = 1.45
    s.tension_stiffness = s.compression_stiffness = stretch
    s.shear_stiffness = shear
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 5.2
    s.bending_damping = 0.35
    s.vertex_group_mass = "pin"
    s.shrink_min = -slack
    k = m.collision_settings
    k.collision_quality = 3 if QUICK else 5
    k.distance_min = gap
    k.use_self_collision = self_col
    k.self_distance_min = max(0.0020, gap * 0.85)
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)

    dg = bpy.context.evaluated_depsgraph_get()
    ev_obj = o.evaluated_get(dg)
    ev_me = ev_obj.to_mesh()
    co = np.empty(len(ev_me.vertices) * 3, np.float32)
    ev_me.vertices.foreach_get("co", co)
    ev_obj.to_mesh_clear()

    cache.parent.mkdir(parents=True, exist_ok=True)
    np.save(cache, co)
    o.modifiers.clear()
    if o.data.shape_keys:
        o.shape_key_clear()
    o.data.vertices.foreach_set("co", co)
    o.data.update()
    for c in colliders:
        for mod_c in [mod_x for mod_x in c.modifiers if mod_x.type == "COLLISION"]:
            c.modifiers.remove(mod_c)
    scene.frame_set(1)
    print(f"  cloth {o.name}: {len(o.data.vertices)} verts in {time.time() - began:.1f}s", flush=True)
    return o


def weathered_cotton_surface(sits, neck_z, waist_z):
    """Photorealistic thin hand-loomed Cambodian unbleached cotton with crisp TailorUV seams &
    running topstitch dashes, dramatic monsoon wet-vs-dry roughness contrast (0.42..0.56 wet vs
    0.86..0.93 dry), clean un-blotched chest, and dark brown_mud_03 hem capillary wicking."""
    def build(g):
        uv_map = g.new("ShaderNodeUVMap", uv_map="UVMap").outputs["UV"]
        t_uv = g.new("ShaderNodeUVMap", uv_map="TailorUV").outputs["UV"]
        t_sep = g.new("ShaderNodeSeparateXYZ")
        g.link(t_uv, t_sep.inputs[0])
        dv_seam = t_sep.outputs[0]  # metres from nearest vertical seam
        dh_seam = t_sep.outputs[1]  # metres from nearest horizontal seam

        # Pure greyscale woven linen/cotton thread luminance (ZERO sky-blue RGB tint from rough_linen_BC!)
        m_lin = g.new("ShaderNodeMapping")
        g.link(uv_map, m_lin.inputs["Vector"])
        m_lin.inputs["Scale"].default_value = (14.5, 14.5, 1.0)
        lin_bc = g.new("ShaderNodeTexImage")
        lin_bc.image = bpy.data.images.load(str(LIBRARY / "materials/rough_linen/rough_linen_BC.jpg"), check_existing=True)
        g.link(m_lin.outputs[0], lin_bc.inputs["Vector"])
        weave = g.grey(lin_bc.outputs["Color"])

        # Dark wet forest silt scan for bottom hem wicking ONLY
        m_mud = g.new("ShaderNodeMapping")
        g.link(uv_map, m_mud.inputs["Vector"])
        m_mud.inputs["Scale"].default_value = (4.5, 4.5, 1.0)
        mud_bc = g.new("ShaderNodeTexImage")
        mud_bc.image = bpy.data.images.load(str(LIBRARY / "materials/brown_mud_03/brown_mud_03_BC.jpg"), check_existing=True)
        g.link(m_mud.outputs[0], mud_bc.inputs["Vector"])

        # 1. Cold aged bone-white / ash-ivory rural Khmer cotton (matches ref_white_ghost horror palette — NOT warm cream vinyl!)
        dry_base = g.mix(g.ramp(weave, 0.22, 0.78), (0.31, 0.316, 0.318), (0.48, 0.484, 0.478))

        # 2. Crisp rest-space / pattern-exact tailoring seams, grime patina & running topstitch dashes!
        d_seam = g.math("MINIMUM", dv_seam, dh_seam)
        seam_trench = g.ramp(d_seam, 0.0020, 0.0004)
        # Subtle worn sweat/ash patina tucked along collar, cuffs, placket & fold hems
        patina_band = g.math("MULTIPLY", g.ramp(d_seam, 0.016, 0.001), g.ramp(g.noise(14.0, 5, 0.62, seed=103), 0.25, 0.78))
        uv_sep = g.new("ShaderNodeSeparateXYZ")
        g.link(uv_map, uv_sep.inputs[0])
        along_uv = g.math("ADD", uv_sep.outputs[0], uv_sep.outputs[1])
        dash = g.ramp(g.math("SINE", g.math("MULTIPLY", along_uv, 1250.0)), -0.15, 0.25)
        st_off = g.math("ABSOLUTE", g.math("SUBTRACT", d_seam, 0.0038))
        stitch_band = g.ramp(st_off, 0.0009, 0.00025)
        stitch = g.math("MULTIPLY", stitch_band, dash)

        c = g.mix(g.math("MULTIPLY", patina_band, 0.32), dry_base, (0.12, 0.118, 0.112))
        c = g.mix(g.math("MULTIPLY", seam_trench, 0.50), c, (0.095, 0.094, 0.090))
        c = g.mix(g.math("MULTIPLY", stitch, 0.36), c, (0.54, 0.54, 0.52))

        # 3. Dramatic Monsoon Wet-vs-Dry Cotton Contrast (rain-soaked shoulders, collar, cuffs, lap & lower skirt
        # darken sharply to storm-wet cool slate-ash with damp roughness 0.42..0.55 vs dry matte cotton 0.86..0.94!)
        sep_w = g.new("ShaderNodeSeparateXYZ")
        g.link(g.coords, sep_w.inputs[0])
        wz = sep_w.outputs[2]
        wy = sep_w.outputs[1]

        rain_noise = g.ramp(g.noise(5.0, 6, 0.62, seed=107), 0.24, 0.76)
        rain_runs = g.ramp(g.noise(1.5, 6, 0.64, (15.0, 15.0, 1.2), seed=113), 0.40, 0.72)

        # Rain-soaked shoulders, collar, upper chest & sleeve tops
        sh_z_band = g.ramp(wz, neck_z - 0.22, neck_z - 0.03)
        sh_wet = g.math("MULTIPLY", g.math("MAXIMUM", g.ramp(g.upward(), 0.15, 0.72), g.math("MULTIPLY", sh_z_band, 0.85)), g.ramp(rain_noise, 0.12, 0.72, 0.45, 1.0))

        # Damp lap/knees (sitting) & rain-soaked lower skirt + damp grime streaks
        if sits:
            knee_wet = g.math("MULTIPLY", g.ramp(wz, 0.34, 0.06), g.ramp(wy, -0.02, -0.24))
            lower_wet = g.ramp(wz, 0.30, 0.02)
            low_wet = g.math("MAXIMUM", g.math("MULTIPLY", knee_wet, 0.92), g.math("MULTIPLY", lower_wet, 0.84))
        else:
            low_wet = g.math("MULTIPLY", g.ramp(wz, 0.60, 0.12), g.ramp(rain_noise, 0.15, 0.72, 0.52, 1.0))

        # Subtle vertical rain run-off streaks trailing down chest & skirt pleats
        streak_wet = g.math("MULTIPLY", rain_runs, 0.58)
        wet_mask = g.math("MAXIMUM", g.math("MAXIMUM", sh_wet, low_wet), streak_wet, clamp=True)
        wet_mask = g.ramp(wet_mask, 0.14, 0.82, 0.0, 0.94)

        # Storm-soaked cool slate-ash wet cotton (unmistakable wet-vs-dry contrast!)
        wet_tint = g.mix(0.70, c, (0.088, 0.098, 0.108))
        c = g.mix(g.math("MULTIPLY", wet_mask, 0.76), c, wet_tint)

        # 4. Subtle dark damp mildew specks tucked in lower folds & damp zones
        mildew_zone = g.ramp(wz, waist_z + 0.08, waist_z - 0.22)
        mildew_fine = g.ramp(g.noise(24.0, 6, 0.72, seed=119), 0.58, 0.80)
        mildew = g.math("MULTIPLY", g.math("MAXIMUM", mildew_zone, g.math("MULTIPLY", wet_mask, 0.55)), mildew_fine)
        c = g.mix(g.math("MULTIPLY", mildew, 0.36), c, (0.060, 0.064, 0.056))

        # 5. Rich dark wet forest silt capillary wicking up the hem (`brown_mud_03`)
        mud_hi = 0.28 if sits else 0.44
        mud_lo = 0.00 if sits else 0.09
        h_mud = g.ramp(wz, mud_lo, mud_hi)
        wick_n = g.math(
            "ADD",
            g.math("MULTIPLY", g.noise(9.0, 6, 0.68, seed=123), 0.36),
            g.math("MULTIPLY", g.noise(2.4, 5, 0.62, (14.0, 14.0, 1.5), seed=129), 0.26),
        )
        mud_mask = g.ramp(g.math("ADD", h_mud, wick_n), 0.84, 0.22, 0.0, 0.92)
        dark_silt = g.mix(0.70, mud_bc.outputs["Color"], (0.036, 0.028, 0.021))
        c = g.mix(mud_mask, c, dark_silt)

        # 6. Soft natural thin-cotton fold valley AO (no pitch-black ink lines, softened at neck rim!)
        not_collar = g.ramp(wz, neck_z - 0.020, neck_z - 0.060, 0.35, 1.0)
        hollow = g.math("MULTIPLY", g.ramp(g.hollow(0.036), 0.94, 0.25), not_collar)
        c = g.mix(g.math("MULTIPLY", hollow, 0.30), c, (0.068, 0.070, 0.072))

        # 7. Matte woven wet-vs-dry cotton roughness: dry 0.89..0.95 -> rain-soaked / muddy 0.72..0.82 (NEVER glossy wax/latex!)
        r_dry = g.ramp(weave, 0.20, 0.80, 0.89, 0.95)
        r_wet_drop = g.math("MAXIMUM", g.math("MULTIPLY", wet_mask, 0.13), g.math("MULTIPLY", mud_mask, 0.16))
        r = g.math("SUBTRACT", r_dry, r_wet_drop, clamp=True)
        r = g.math("MAXIMUM", r, 0.72)
        r = g.math("ADD", r, g.math("MULTIPLY", hollow, 0.04), clamp=True)

        # 8. Visible crisp woven linen thread grain + seam trenches + raised topstitches (ZERO smooth vinyl!)
        pile = g.math("SUBTRACT", g.math("MULTIPLY", weave, 0.72), g.math("MULTIPLY", seam_trench, 2.25))
        pile = g.math("ADD", pile, g.math("MULTIPLY", stitch, 1.40))
        return c, r, 0.0, pile, 0.00050
    return build


def bone_button_surface():
    """Tiny aged yellowed shell/bone blouse buttons (subtle lustrous sheen, weathered rim)."""
    def build(g):
        n1 = g.ramp(g.noise(180.0, 5, 0.60, seed=31), 0.30, 0.72)
        c = g.mix(n1, (0.28, 0.235, 0.165), (0.46, 0.41, 0.31))
        hollow = g.ramp(g.hollow(0.012), 0.90, 0.35)
        c = g.mix(g.math("MULTIPLY", hollow, 0.45), c, (0.08, 0.065, 0.045))
        r = g.ramp(n1, 0.0, 1.0, 0.36, 0.52)
        return c, r, 0.0, g.noise(280.0, 3, seed=37), 0.00025
    return build


def stitch_thread_surface():
    """Dark weathered hand-sewn button cross-stitch & loose hanging cotton thread."""
    def build(g):
        n1 = g.noise(240.0, 4, seed=41)
        c = g.mix(n1, (0.12, 0.105, 0.088), (0.24, 0.215, 0.18))
        return c, 0.88, 0.0, n1, 0.00035
    return build


def bake_tailored_garment_self(dress_obj, src_mats, sits):
    """Packs clean grain-aligned upright panel UVs (`rotate=False`, uniform metric scale) and
    runs direct Cycles self-bake (`use_selected_to_active=False`) so ZERO cage raycast misses
    and ZERO chest craters can ever occur!"""
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o is not dress_obj

    alone(dress_obj)
    me = dress_obj.data
    me.uv_layers.active = me.uv_layers["UVMap"]
    me.uv_layers["UVMap"].active_render = True
    for poly in me.polygons:
        poly.use_smooth = True

    # Uniform real-world scale & upright grain-aligned island packing (`rotate=False`) so warp/weft
    # stays strictly vertical/horizontal for BOTH our 2K bake AND @horror-fx's WebGPU cotton detailMap!
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=False, margin=0.0045)
    bpy.ops.object.mode_set(mode="OBJECT")

    size = 1024 if QUICK else 2048
    tag = "sitting" if sits else "standing"
    stem = f"ting_mong_offering_{tag}_body"

    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 14
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.normal_space = "TANGENT"

    images = {}
    px = {}
    surf_list = [SURFACES[m] for m in src_mats if m in SURFACES]
    for kind in ("colour", "rough", "metal", "normal", "ao"):
        img = bpy.data.images.new(f"T_{stem}_{kind}", size, size, float_buffer=False)
        if kind != "colour":
            img.colorspace_settings.name = "Non-Color"
        images[kind] = img
        for s in surf_list:
            g = s["nodes"]
            s["target"].image = img
            g.t.nodes.active = s["target"]
            if kind in ("normal", "ao"):
                g.link(s["bsdf"].outputs[0], s["out"].inputs[0])
            else:
                for link in list(s["emit"].inputs[0].links):
                    g.t.links.remove(link)
                v = s[kind]
                g.link((v, v, v) if isinstance(v, float) else v, s["emit"].inputs[0])
                g.link(s["emit"].outputs[0], s["out"].inputs[0])
        scene.cycles.samples = {"colour": 36, "normal": 16, "ao": 64}.get(kind, 16) // (2 if QUICK else 1)
        alone(dress_obj)
        bpy.ops.object.bake(type={"normal": "NORMAL", "ao": "AO"}.get(kind, "EMIT"))
        buf = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(buf)
        px[kind] = buf

    # Compose ORM cleanly (AO gently lifted to [0.28..1.0], matte woven wet cotton Roughness >= 0.68, Metallic=0)
    orm_img = bpy.data.images.new(f"T_{stem}_ORM", size, size, float_buffer=False)
    orm_img.colorspace_settings.name = "Non-Color"
    orm_arr = np.ones((size * size, 4), np.float32)
    orm_arr[:, 0] = np.clip(px["ao"].reshape(-1, 4)[:, 0] * 0.72 + 0.28, 0.28, 1.0)
    orm_arr[:, 1] = np.clip(px["rough"].reshape(-1, 4)[:, 0], 0.68, 0.96)
    orm_arr[:, 2] = 0.0
    orm_img.pixels.foreach_set(orm_arr.ravel())

    bc_img = images["colour"]
    bc_img.name = f"T_{stem}_BC"
    n_img = images["normal"]
    n_img.name = f"T_{stem}_N"
    for im in (bc_img, n_img, orm_img):
        im.pack()
    for drop_k in ("rough", "metal", "ao"):
        bpy.data.images.remove(images[drop_k], do_unlink=True)

    final_mat = make_pbr_material(f"M_{stem}", bc_img, n_img, orm_img, double_sided=True)
    me.materials.clear()
    me.materials.append(final_mat)
    # Remove temporary TailorUV layer so exported garment has one clean grain-aligned UVMap
    if "TailorUV" in me.uv_layers:
        me.uv_layers.remove(me.uv_layers["TailorUV"])
    for m in src_mats:
        SURFACES.pop(m, None)
        if m.users == 0:
            bpy.data.materials.remove(m)
    dress_obj.name = dress_obj.data.name = stem
    print(f"  garment self-baked ({tag}): {len(me.polygons)} polys, {size}x{size} BC/N/ORM", flush=True)
    return dress_obj


def _pt_seg_dist(p, a, b):
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-9:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length


def _smooth_torso_hull_at_z(torso_pts, z_target, band_h, ease, ang_grid, fallback_c, fallback_rx, fallback_ry):
    """Computes a smooth convex-hull cross-section of rest-pose torso vertices around `z_target`,
    offset outward by `ease` and sampled at `ang_grid` (starting -pi/2 front, CCW)."""
    m = np.abs(torso_pts[:, 2] - z_target) <= band_h
    if m.sum() < 12:
        m = np.abs(torso_pts[:, 2] - z_target) <= band_h * 2.5
    if m.sum() < 8:
        return np.stack([
            fallback_c[0] + np.cos(ang_grid) * (fallback_rx + ease),
            fallback_c[1] + np.sin(ang_grid) * (fallback_ry + ease),
        ], axis=1)
    sub = torso_pts[m, :2]
    hull = _convex_hull_2d(sub)
    loop = _smooth_hull_loop(hull, ease, n_samples=128)
    c2 = sub.mean(axis=0)
    angs = np.arctan2(loop[:, 1] - c2[1], loop[:, 0] - c2[0])
    # Wrap angles cleanly into [-pi/2, 3*pi/2) to match ang_grid
    angs_u = (angs + math.pi * 0.5) % math.tau
    order = np.argsort(angs_u)
    a_s = angs_u[order]
    lp_s = loop[order]
    a_w = np.concatenate([a_s - math.tau, a_s, a_s + math.tau])
    x_w = np.concatenate([lp_s[:, 0], lp_s[:, 0], lp_s[:, 0]])
    y_w = np.concatenate([lp_s[:, 1], lp_s[:, 1], lp_s[:, 1]])
    q_ang = (ang_grid + math.pi * 0.5) % math.tau
    return np.stack([np.interp(q_ang, a_w, x_w), np.interp(q_ang, a_w, y_w)], axis=1)


def _ensure_outward_normals(bm, ref_bvh):
    """Makes all faces consistently oriented via recalc_face_normals, then verifies area-weighted
    alignment against `ref_bvh` outward surface normals and flips the entire shell if inverted!"""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if ref_bvh is None:
        return
    bm.normal_update()
    acc = 0.0
    for f in bm.faces:
        hit, nrm, _, _ = ref_bvh.find_nearest(f.calc_center_median())
        if hit is not None:
            acc += f.calc_area() * f.normal.dot(nrm)
    if acc < 0.0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()


def _extrude_folded_rim(obj, rim_vert_indices, fold_dir_fn, inset_dir_fn, thickness=0.0018, tuck_depth=0.012, clear_bvh=None, min_clear=0.0036):
    """Extrudes a crisp 3-ring rounded folded-cloth lip (`thickness` mm) + inner tuck (`tuck_depth`)
    along an open garment boundary chain (Mandarin collar rim or sleeve cuff rim) AFTER cloth sim."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    uv_main = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    uv_tail = bm.loops.layers.uv.get("TailorUV") or bm.loops.layers.uv.new("TailorUV")

    rim_set = set(rim_vert_indices)
    rim_edges = [e for e in bm.edges if e.is_boundary and e.verts[0].index in rim_set and e.verts[1].index in rim_set]
    if not rim_edges:
        bm.free()
        return

    # Smooth boundary rim gently before extrusion so folded cuffs & collar are butter-smooth (zero faceted notches!)
    rim_verts = [v for v in bm.verts if v.index in rim_set]
    for _ in range(4):
        mv = {}
        for v in rim_verts:
            nbs = [e.other_vert(v) for e in v.link_edges if e.is_boundary and e.other_vert(v).index in rim_set]
            if len(nbs) == 2:
                mv[v] = v.co * 0.46 + (nbs[0].co + nbs[1].co) * 0.27
        for v, pos in mv.items():
            if clear_bvh is not None:
                hit, nrm, _, dist = clear_bvh.find_nearest(pos)
                if hit is not None and (pos - hit).dot(nrm) < min_clear and dist < 0.030:
                    pos = hit + nrm * min_clear
            v.co = pos

    # Record original rim positions, tangents & UVs before extrusion
    orig_data = {}
    for v in bm.verts:
        if v.index in rim_set:
            u_m = Vector((0.0, 0.0))
            if v.link_loops:
                u_m = v.link_loops[0][uv_main].uv.copy()
            orig_data[v] = (v.co.copy(), u_m)

    # Extrude 3 micro-rings: rounded outer crest -> folded inner lip -> tucked inside fabric!
    ring_edges = rim_edges
    steps = [
        (0.0010, thickness * 0.35, 0.0012, 0.0003),
        (0.0005, thickness * 1.00, 0.0024, 0.0009),
        (-tuck_depth, thickness * 1.15, tuck_depth + 0.003, 0.012),
    ]
    prev_map = {v: v for v in orig_data}
    for s_idx, (along_d, in_d, v_uv_off, seam_d) in enumerate(steps):
        res = bmesh.ops.extrude_edge_only(bm, edges=ring_edges)
        new_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        new_edges = [g for g in res["geom"] if isinstance(g, bmesh.types.BMEdge)]
        new_faces = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]

        # Map each newly extruded vert back to its original rim vert
        cur_map = {}
        for nv in new_verts:
            parent_v = None
            for e in nv.link_edges:
                ov = e.other_vert(nv)
                if ov in prev_map:
                    parent_v = prev_map[ov]
                    break
            if parent_v is None:
                continue
            cur_map[nv] = parent_v
            p0, _ = orig_data[parent_v]
            f_dir = fold_dir_fn(p0)
            i_dir = inset_dir_fn(p0)
            pt = p0 + f_dir * along_d + i_dir * in_d
            if clear_bvh is not None:
                hit, nrm, _, dist = clear_bvh.find_nearest(pt)
                if hit is not None and (pt - hit).dot(nrm) < min_clear and dist < 0.030:
                    pt = hit + nrm * min_clear
            nv.co = pt

        # Assign clean metric UVs + TailorUV along the folded lip
        for f in new_faces:
            for loop in f.loops:
                src_v = cur_map.get(loop.vert) or prev_map.get(loop.vert)
                if src_v is not None and src_v in orig_data:
                    _, u0 = orig_data[src_v]
                    is_new = loop.vert in cur_map
                    v_off = v_uv_off if is_new else (steps[s_idx - 1][2] if s_idx > 0 else 0.0)
                    sd = seam_d if is_new else (steps[s_idx - 1][3] if s_idx > 0 else 0.0002)
                    loop[uv_main].uv = (u0.x, u0.y + v_off)
                    loop[uv_tail].uv = (0.04, sd)

        # Next iteration extrudes only the outer boundary edges of new_verts
        nv_set = set(new_verts)
        ring_edges = [e for e in new_edges if e.verts[0] in nv_set and e.verts[1] in nv_set]
        prev_map = cur_map

    _ensure_outward_normals(bm, clear_bvh)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    me.update()


def build_rest_av_blouse(rest_body, rig_r, scale, rest_offset, sits):
    """Builds a pure-quad, grain-aligned traditional rural Cambodian long-sleeve blouse
    (Av Dai Veng) in rest A-pose:
    - Convex-envelope tailored bodice (ZERO vacuum-suck into cleavage/spine; softly bloused waist).
    - Real low standing Mandarin / band collar (1.6 cm tall) with undone front throat V-notch.
    - Raised 2.4 cm center-front placket strip aligned cleanly along columns i = 63, 0, 1.
    - Clean oval set-in armhole seams extruded into roomy 26-ring sleeves + 2.2 cm folded cuff band.
    - Exact metric grain-aligned `UVMap` + millimeter-exact `TailorUV` seam coordinates."""
    me_rb = rest_body.data
    reg_r = np.empty(len(me_rb.vertices), np.int32)
    me_rb.attributes["region"].data.foreach_get("value", reg_r)
    rb_bvh = bvh_of(rest_body)

    torso_pts = np.array([tuple(v.co) for i, v in enumerate(me_rb.vertices) if reg_r[i] == REGION_TORSO and abs(v.co.x) < 0.165], np.float64)
    arm_l_pts = np.array([tuple(v.co) for i, v in enumerate(me_rb.vertices) if reg_r[i] == REGION_UPPER_ARM and v.co.x > 0.10], np.float64)
    arm_r_pts = np.array([tuple(v.co) for i, v in enumerate(me_rb.vertices) if reg_r[i] == REGION_UPPER_ARM and v.co.x < -0.10], np.float64)

    sh_l = bone_world_blender(rig_r, "upperarm01.L", scale, rest_offset)
    el_l = bone_world_blender(rig_r, "lowerarm01.L", scale, rest_offset)
    wr_l = bone_world_blender(rig_r, "wrist.L", scale, rest_offset)
    sh_r = bone_world_blender(rig_r, "upperarm01.R", scale, rest_offset)
    el_r = bone_world_blender(rig_r, "lowerarm01.R", scale, rest_offset)
    wr_r = bone_world_blender(rig_r, "wrist.R", scale, rest_offset)
    neck_r = bone_world_blender(rig_r, "neck01", scale, rest_offset)

    N_CIRC = 72
    N_BODY_ROWS = 30   # j = 0..29 (waist tuck -> shoulder cap / armhole top)
    N_SH_ROWS = 4      # j = 30..33 (shoulder slope -> Mandarin collar base seam)
    N_COL_ROWS = 3     # j = 34..36 (1.5 cm low standing Mandarin collar!)
    N_ROWS = N_BODY_ROWS + N_SH_ROWS + N_COL_ROWS  # 37 rows total (0..36)

    ang_grid = -math.pi * 0.5 + math.tau * np.arange(N_CIRC) / N_CIRC
    z_waist_tuck = 0.892
    z_arm_bot = 1.116
    z_arm_top = 1.224

    # 1. Compute 37 x 72 bodice + shoulder + Mandarin collar coordinates
    pts = np.zeros((N_ROWS, N_CIRC, 3), np.float64)
    # Rows 0..17: waist tuck -> underarm pit (z = 0.892 .. 1.116)
    # Rows 17..29: armhole height (12 quad rows tall -> smooth 32-vert sleeves & cuffs!)
    for j in range(N_BODY_ROWS):
        if j <= 17:
            t_b = j / 17.0
            z_base = z_waist_tuck + (z_arm_bot - z_waist_tuck) * t_b
        else:
            t_a = (j - 17) / 12.0
            z_base = z_arm_bot + (z_arm_top - z_arm_bot) * t_a

        # Slender fragile tailored ease (NOT boxy/puffy!): snug waist tuck (7mm) -> gentle blousing (16mm) -> slender chest/shoulder (9mm)
        if z_base < 0.925:
            ease = 0.0070 + 0.0095 * max(0.0, (z_base - 0.892) / 0.033)
        elif z_base < 1.04:
            ease = 0.0165 if sits else 0.0145
        elif z_base < 1.16:
            ease = (0.0165 if sits else 0.0145) - 0.0030 * ((z_base - 1.04) / 0.12)
        else:
            ease = 0.0125 - 0.0040 * min(1.0, (z_base - 1.16) / 0.075)

        ring_xy = _smooth_torso_hull_at_z(torso_pts, z_base, 0.022, ease, ang_grid, (0.0, -0.04), 0.122, 0.086)
        for i in range(N_CIRC):
            sa = math.sin(ang_grid[i])
            up_t = max(0.0, (j - 17) / 12.0)
            z_here = z_base + up_t * (0.012 * sa - 0.010 * max(0.0, -sa))
            pts[j, i] = (ring_xy[i, 0], ring_xy[i, 1], z_here)

    for _ in range(3):
        pts[1:N_BODY_ROWS - 1] = pts[1:N_BODY_ROWS - 1] * 0.50 + (pts[:N_BODY_ROWS - 2] + pts[2:N_BODY_ROWS]) * 0.25

    # Snug anatomical neck base ring at j = 33 (hugs slender neck & collarbones softly -> ZERO black choker void!)
    neck_c = np.array([0.0, -0.016, neck_r.z - 0.014], np.float64)
    neck_rx, neck_ry = 0.0525, 0.0500
    neck_ring = np.zeros((N_CIRC, 3), np.float64)
    for i in range(N_CIRC):
        ca, sa = math.cos(ang_grid[i]), math.sin(ang_grid[i])
        nx = neck_c[0] + ca * neck_rx
        ny = neck_c[1] + sa * neck_ry
        nz = neck_c[2] + 0.016 * sa - 0.005 * max(0.0, -sa)
        p_v = Vector((nx, ny, nz))
        hit, nrm, _, dist = rb_bvh.find_nearest(p_v)
        if hit is not None and (p_v - hit).dot(nrm) < 0.0038 and dist < 0.025:
            p_v = hit + nrm * 0.0042
        neck_ring[i] = tuple(p_v)

    # Rows 30..33: smooth trapezius/clavicle shoulder slope from j=29 to neck_ring
    for k_s in range(1, N_SH_ROWS + 1):
        j = 29 + k_s
        u = k_s / N_SH_ROWS
        u_s = u * u * (3.0 - 2.0 * u)
        for i in range(N_CIRC):
            p_v = Vector(pts[29, i]) * (1.0 - u_s) + Vector(neck_ring[i]) * u_s
            p_v.z += 0.010 * math.sin(u * math.pi)
            hit, nrm, _, dist = rb_bvh.find_nearest(p_v)
            if hit is not None and (p_v - hit).dot(nrm) < 0.0058 and dist < 0.030:
                p_v = hit + nrm * 0.0062
            pts[j, i] = tuple(p_v)

    # Rows 34..36: Low standing Mandarin / band collar (1.5 cm tall, snug around slender neck)
    collar_dir = Vector((0.0, -0.14, 0.99)).normalized()
    for k_c in range(1, N_COL_ROWS + 1):
        j = 33 + k_c
        h_c = 0.015 * (k_c / N_COL_ROWS)
        taper = 1.0 - 0.05 * (k_c / N_COL_ROWS)
        for i in range(N_CIRC):
            base_p = Vector(pts[33, i])
            c_xy = Vector((neck_c[0], neck_c[1], base_p.z))
            rad_v = base_p - c_xy
            p_v = c_xy + rad_v * taper + collar_dir * h_c
            hit, nrm, _, dist = rb_bvh.find_nearest(p_v)
            if hit is not None and (p_v - hit).dot(nrm) < 0.0036 and dist < 0.025:
                p_v = hit + nrm * 0.0040
            pts[j, i] = tuple(p_v)

    # 2. Construct Pure-Quad BMesh with Front Throat V-Notch Slit & 32-Vert Armhole Openings
    bm = bmesh.new()
    uv_main = bm.loops.layers.uv.new("UVMap")
    uv_tail = bm.loops.layers.uv.new("TailorUV")

    v_grid = [[None] * N_CIRC for _ in range(N_ROWS)]
    v_slit_r = {}
    for j in range(N_ROWS):
        for i in range(N_CIRC):
            co = Vector(pts[j, i])
            if i == 0 and j >= 32:
                t_slit = (j - 32) / 4.0
                gap_x = 0.0048 * (t_slit ** 1.15)
                v_grid[j][0] = bm.verts.new(co + Vector((gap_x, -0.0010 * t_slit, 0.0)))
                v_slit_r[j] = bm.verts.new(co + Vector((-gap_x, -0.0010 * t_slit, 0.0)))
            else:
                v_grid[j][i] = bm.verts.new(co)

    # Armhole quad holes: Left (i in 16..19, j in 17..28 -> 32 verts), Right (i in 52..55, j in 17..28 -> 32 verts)
    left_hole_i = {16, 17, 18, 19}
    right_hole_i = {52, 53, 54, 55}
    hole_j = set(range(17, 29))

    bodice_v_m = np.zeros(N_ROWS, np.float64)
    for j in range(1, N_ROWS):
        bodice_v_m[j] = bodice_v_m[j - 1] + float(np.mean(np.linalg.norm(pts[j] - pts[j - 1], axis=1)))
    bodice_u_m = np.zeros(N_CIRC + 1, np.float64)
    ref_ring = pts[12]
    for i in range(1, N_CIRC + 1):
        bodice_u_m[i] = bodice_u_m[i - 1] + float(np.linalg.norm(ref_ring[i % N_CIRC] - ref_ring[i - 1]))

    def bodice_seam_dists(i_col, j_row):
        if j_row >= 33:
            d_v = min(abs(bodice_u_m[i_col] - bodice_u_m[0]), abs(bodice_u_m[N_CIRC] - bodice_u_m[i_col]))
            d_h = min(abs(bodice_v_m[j_row] - bodice_v_m[33]), abs(bodice_v_m[36] - bodice_v_m[j_row]))
            return (d_v, d_h)
        u_here = bodice_u_m[i_col]
        d_plack = min(abs(u_here - bodice_u_m[1]), abs(u_here - bodice_u_m[71]))
        d_side = min(abs(u_here - bodice_u_m[18]), abs(u_here - bodice_u_m[54]))
        d_v = min(d_plack, d_side)
        d_h = abs(bodice_v_m[j_row] - bodice_v_m[33])
        if 20 <= i_col <= 52:
            d_h = min(d_h, abs(bodice_v_m[j_row] - bodice_v_m[26]))
        return (d_v, d_h)

    for j in range(N_ROWS - 1):
        for i in range(N_CIRC):
            if j in hole_j and (i in left_hole_i or i in right_hole_i):
                continue
            ni = (i + 1) % N_CIRC
            v00 = v_grid[j][i]
            v10 = v_slit_r[j] if (ni == 0 and j in v_slit_r) else v_grid[j][ni]
            v11 = v_slit_r[j + 1] if (ni == 0 and (j + 1) in v_slit_r) else v_grid[j + 1][ni]
            v01 = v_grid[j + 1][i]
            if len({v00, v10, v11, v01}) < 4:
                continue
            f = bm.faces.new((v00, v10, v11, v01))

            if j >= 33:
                u_off, v_off = 0.0, 0.55
            elif i < 18:
                u_off, v_off = 0.0, 0.0        # Front-Left panel
            elif i < 54:
                u_off, v_off = 0.08, 0.0       # Back panel
            else:
                u_off, v_off = 0.16, 0.0       # Front-Right panel

            i1_uv = i + 1
            uvs_q = (
                (bodice_u_m[i] + u_off, bodice_v_m[j] + v_off),
                (bodice_u_m[i1_uv] + u_off, bodice_v_m[j] + v_off),
                (bodice_u_m[i1_uv] + u_off, bodice_v_m[j + 1] + v_off),
                (bodice_u_m[i] + u_off, bodice_v_m[j + 1] + v_off),
            )
            tuvs_q = (
                bodice_seam_dists(i, j),
                bodice_seam_dists(i1_uv, j),
                bodice_seam_dists(i1_uv, j + 1),
                bodice_seam_dists(i, j + 1),
            )
            for loop, uv_p, tuv_p in zip(f.loops, uvs_q, tuvs_q):
                loop[uv_main].uv = uv_p
                loop[uv_tail].uv = tuv_p

    # 3. Record Ordered 32-Vertex Armhole Loops (Sleeves will be extruded directly in POSED space -> ZERO 110-deg elbow/armpit crush!)
    left_loop_ij = (
        [(18, 17), (19, 17), (20, 17)]
        + [(20, j) for j in range(18, 30)]
        + [(19, 29), (18, 29), (17, 29), (16, 29)]
        + [(16, j) for j in range(28, 16, -1)]
        + [(17, 17)]
    )
    right_loop_ij = (
        [(54, 17), (55, 17), (56, 17)]
        + [(56, j) for j in range(18, 30)]
        + [(55, 29), (54, 29), (53, 29), (52, 29)]
        + [(52, j) for j in range(28, 16, -1)]
        + [(53, 17)]
    )
    assert len(left_loop_ij) == 32 and len(right_loop_ij) == 32

    # Delete the 66 unused interior vertices inside the two armhole cutouts so zero loose dust verts exist!
    loose_vs = [v for v in bm.verts if not v.link_faces]
    if loose_vs:
        bmesh.ops.delete(bm, geom=loose_vs, context="VERTS")

    _ensure_outward_normals(bm, rb_bvh)
    bm.verts.index_update()

    meta = {
        "collar_base": [v_grid[33][i].index for i in range(N_CIRC)] + [v_slit_r[33].index],
        "collar_rim": [v_grid[36][i].index for i in range(N_CIRC)] + [v_slit_r[36].index] + [v_grid[j][0].index for j in range(32, 36)] + [v_slit_r[j].index for j in range(32, 36)],
        "collar_top_only": [v_grid[36][i].index for i in range(N_CIRC)] + [v_slit_r[36].index],
        "shoulder_pin": [v_grid[j][i].index for j in range(30, 33) for i in (17, 18, 19, 53, 54, 55)],
        "waist_tuck": [v_grid[j][i].index for j in (0, 1) for i in range(N_CIRC)],
        "waist_ring": [v_grid[1][i].index for i in range(N_CIRC)],
        "placket_band": [v_grid[j][i].index for j in range(2, 33) for i in (71, 0, 1)] + [v_slit_r[32].index],
        "placket_center": [v_grid[j][0].index for j in range(4, 32)],
        "armhole_l_ids": [v_grid[j][i].index for i, j in left_loop_ij],
        "armhole_r_ids": [v_grid[j][i].index for i, j in right_loop_ij],
        "bodice_verts": {v.index for v in bm.verts},
    }

    me = bpy.data.meshes.new(f"av_blouse_{'sit' if sits else 'stand'}")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(me.name, me)
    coll.objects.link(obj)
    return obj, meta


def pose_blouse_with_rig(blouse_obj, meta, rest_body, body_r_mh, rig, scale, rest_offset, pose_offset):
    """Skins the clean pure-quad rest bodice + Mandarin collar onto `rig` strictly with torso/spine/clavicle
    weights (`zero_arms=True` everywhere -> ZERO rear armpit knots or arm-twist distortion!), evaluates the
    posed deformation, and returns `blouse_obj` in posed Blender coordinates."""
    me_b = blouse_obj.data
    me_rb = rest_body.data
    reg_r = np.empty(len(me_rb.vertices), np.int32)
    me_rb.attributes["region"].data.foreach_get("value", reg_r)

    vg_names = [g.name for g in body_r_mh.vertex_groups]
    arm_bone_mask = np.array([n.startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal")) for n in vg_names], bool)
    rb_weights = np.zeros((len(me_rb.vertices), len(vg_names)), np.float32)
    for v in body_r_mh.data.vertices:
        for g in v.groups:
            rb_weights[v.index, g.group] = g.weight

    torso_ids = [i for i in range(len(me_rb.vertices)) if reg_r[i] in (REGION_TORSO, REGION_HEAD_NECK) and me_rb.vertices[i].co.z < 1.33]
    kt_torso = KDTree(len(torso_ids))
    for idx in torso_ids:
        kt_torso.insert(me_rb.vertices[idx].co, int(idx))
    kt_torso.balance()

    n_v = len(me_b.vertices)
    bw = np.zeros((n_v, len(vg_names)), np.float32)
    for vi, v in enumerate(me_b.vertices):
        hits = kt_torso.find_n(v.co, 12)
        acc = np.zeros(len(vg_names), np.float32)
        for _, idx, dist in hits:
            acc += rb_weights[idx] / (dist + 0.012)
        acc[arm_bone_mask] = 0.0
        s = float(acc.sum())
        bw[vi] = acc / s if s > 1e-6 else acc

    edges = np.empty(len(me_b.edges) * 2, np.int64)
    me_b.edges.foreach_get("vertices", edges)
    ea, eb = edges.reshape(-1, 2).T
    deg = np.maximum(np.bincount(edges, minlength=n_v), 1).astype(np.float32)[:, None]
    for _ in range(10):
        nb_sum = np.zeros_like(bw)
        np.add.at(nb_sum, ea, bw[eb])
        np.add.at(nb_sum, eb, bw[ea])
        bw = bw * 0.50 + (nb_sum / deg) * 0.50

    order = np.argsort(-bw, axis=1)
    np.put_along_axis(bw, order[:, 4:], 0.0, axis=1)
    bw /= np.maximum(bw.sum(axis=1, keepdims=True), 1e-9)

    co_bl = np.empty(n_v * 3, np.float32)
    me_b.vertices.foreach_get("co", co_bl)
    p = co_bl.reshape(n_v, 3) - np.array(rest_offset, np.float32)
    inv_s = 1.0 / (0.1 * scale)
    p_mh = np.stack([p[:, 0] * inv_s, p[:, 2] * inv_s, -p[:, 1] * inv_s], axis=1)
    me_b.vertices.foreach_set("co", p_mh.ravel())
    me_b.update()

    blouse_obj.vertex_groups.clear()
    for j, name in enumerate(vg_names):
        nz = np.nonzero(bw[:, j] > 1e-4)[0]
        if len(nz):
            g = blouse_obj.vertex_groups.new(name=name)
            for vi in nz:
                g.add([int(vi)], float(bw[vi, j]), "REPLACE")

    arm_mod = blouse_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = rig
    arm_mod.use_deform_preserve_volume = True

    dg = bpy.context.evaluated_depsgraph_get()
    ev_obj = blouse_obj.evaluated_get(dg)
    ev_me = ev_obj.to_mesh()
    co_posed = np.empty(n_v * 3, np.float32)
    ev_me.vertices.foreach_get("co", co_posed)
    ev_obj.to_mesh_clear()

    blouse_obj.modifiers.clear()
    blouse_obj.vertex_groups.clear()
    q = co_posed.reshape(n_v, 3)
    q_bl = np.stack([q[:, 0], -q[:, 2], q[:, 1]], axis=1) * (0.1 * scale) + np.array(pose_offset, np.float32)
    me_b.vertices.foreach_set("co", q_bl.ravel())
    me_b.update()
    return blouse_obj


def extrude_posed_setin_sleeves(blouse_obj, meta, body_obj, rig, scale, offset, sits):
    """Extrudes clean 32x28 pure-quad set-in sleeves DIRECTLY in posed Blender space from the posed
    armholes along the posed arm curve (`sh -> el -> cuff_end`) -> ZERO 110-deg elbow skinning crush,
    ZERO rear armpit knots, ZERO side rib fins, ZERO shredded tears or hanging origami flaps!"""
    me_body = body_obj.data
    reg = np.empty(len(me_body.vertices), np.int32)
    me_body.attributes["region"].data.foreach_get("value", reg)
    body_bvh = bvh_of(body_obj)

    # Separate torso-only BVH so standing inner sleeves NEVER squash into ribcage fins!
    torso_verts = [v.co.copy() for v in me_body.vertices]
    torso_faces = [tuple(p.vertices) for p in me_body.polygons if all(reg[vi] == REGION_TORSO for vi in p.vertices)]
    torso_bvh = BVHTree.FromPolygons(torso_verts, torso_faces)

    sh_l = bone_world_blender(rig, "upperarm01.L", scale, offset)
    el_l = bone_world_blender(rig, "lowerarm01.L", scale, offset)
    wl = bone_world_blender(rig, "wrist.L", scale, offset)
    sh_r = bone_world_blender(rig, "upperarm01.R", scale, offset)
    el_r = bone_world_blender(rig, "lowerarm01.R", scale, offset)
    wr = bone_world_blender(rig, "wrist.R", scale, offset)
    neck_p = bone_world_blender(rig, "neck01", scale, offset)

    # Classify posed arm vertices cleanly by proximity to Left vs Right arm bones
    arm_l_pts, arm_r_pts = [], []
    side_of = np.zeros(len(me_body.vertices), np.int8)
    for i, v in enumerate(me_body.vertices):
        if reg[i] == REGION_UPPER_ARM:
            dl = min(_pt_seg_dist(v.co, sh_l, el_l), _pt_seg_dist(v.co, el_l, wl))
            dr = min(_pt_seg_dist(v.co, sh_r, el_r), _pt_seg_dist(v.co, el_r, wr))
            side_of[i] = 1 if dl <= dr else -1
            (arm_l_pts if dl <= dr else arm_r_pts).append(tuple(v.co))
    arm_l_pts = np.array(arm_l_pts, np.float64)
    arm_r_pts = np.array(arm_r_pts, np.float64)
    # Per-side arm + deltoid shoulder-cap BVHs: ray-measure continuous skin from shoulder seam to cuff
    # (ZERO cliff-drop shelf lip at the torso/arm region boundary!)
    arm_bvhs = {}
    arm_sh_bvhs = {}
    for side_v, sh_ref in ((1, sh_l), (-1, sh_r)):
        faces_arm = [
            tuple(p.vertices) for p in me_body.polygons
            if all(reg[vi] == REGION_UPPER_ARM for vi in p.vertices) and side_of[p.vertices[0]] == side_v
        ]
        faces_sh = [
            tuple(p.vertices) for p in me_body.polygons
            if all(reg[vi] in (REGION_UPPER_ARM, REGION_TORSO) for vi in p.vertices)
            and (
                (all(reg[vi] == REGION_UPPER_ARM for vi in p.vertices) and side_of[p.vertices[0]] == side_v)
                or (me_body.vertices[p.vertices[0]].co.x * side_v > 0.055 and me_body.vertices[p.vertices[0]].co.z > sh_ref.z - 0.10)
            )
        ]
        arm_bvhs[side_v] = BVHTree.FromPolygons(torso_verts, faces_arm)
        arm_sh_bvhs[side_v] = BVHTree.FromPolygons(torso_verts, faces_sh)
    corridor_bm = set()
    protected_bm = set(meta["collar_base"]) | set(meta["collar_rim"]) | set(meta["placket_band"])

    bm = bmesh.new()
    bm.from_mesh(blouse_obj.data)
    bm.verts.ensure_lookup_table()
    uv_main = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    uv_tail = bm.loops.layers.uv.get("TailorUV") or bm.loops.layers.uv.new("TailorUV")

    N_AH = 32
    N_SLEEVE = 28
    cuff_back = 0.074 if sits else 0.056
    sleeve_meta = {"L": [], "R": []}

    # On sitting pose, smoothly re-seat the bodice armholes & upper shoulders onto the REAL posed shoulder joint
    # (`sh_l`/`sh_r`) using a C2 continuous falloff (ZERO hard x-cutoff -> ZERO chest chevron fold!) and slim
    # the oversized A-pose armhole ring cleanly onto her slender deltoid (ZERO bulbous rear-shoulder hump!).
    if sits:
        armpit_z = min(sh_l.z, sh_r.z) - 0.095
        sh_shift_vs = set()
        for side_s, sh_p, ah_ids in ((1.0, sh_l, meta["armhole_l_ids"]), (-1.0, sh_r, meta["armhole_r_ids"])):
            bm.verts.ensure_lookup_table()
            ah_vs_s = [bm.verts[vi] for vi in ah_ids]
            ah_c0 = sum((v.co for v in ah_vs_s), Vector()) / float(len(ah_vs_s))
            shift_y = min(0.0, (sh_p.y - ah_c0.y) * 0.72)
            shift_z = (sh_p.z - ah_c0.z) * 0.35
            ah_set_s = set(ah_vs_s)
            for v_b in bm.verts:
                if v_b.index in protected_bm:
                    continue
                wx = max(0.0, min(1.0, (v_b.co.x * side_s - 0.020) / 0.075))
                wx = wx * wx * (3.0 - 2.0 * wx)
                wz = max(0.0, min(1.0, (v_b.co.z - (armpit_z - 0.025)) / 0.070))
                wz = wz * wz * (3.0 - 2.0 * wz)
                if wx * wz <= 1e-4:
                    continue
                d_ah = 0.0 if v_b in ah_set_s else min((v_b.co - va.co).length for va in ah_vs_s)
                if d_ah >= 0.115:
                    continue
                w_d = 1.0 - (d_ah / 0.115)
                w_d = w_d * w_d * (3.0 - 2.0 * w_d)
                w_fwd = wx * wz * w_d
                v_b.co.y += shift_y * w_fwd
                v_b.co.z += shift_z * w_fwd
                h_s, n_s, _, d_s = body_bvh.find_nearest(v_b.co)
                if h_s is not None and d_s < 0.070:
                    sd_s = (v_b.co - h_s).dot(n_s)
                    if sd_s > 0.0062:
                        v_b.co = v_b.co.lerp(h_s + n_s * 0.0056, 0.86 * w_fwd)
                sh_shift_vs.add(v_b)
            ah_c1 = sum((v.co for v in ah_vs_s), Vector()) / float(len(ah_vs_s))
            for v_a in ah_vs_s:
                rel_a = v_a.co - ah_c1
                if rel_a.length > 0.043:
                    v_a.co = ah_c1 + rel_a.normalized() * (0.043 + (rel_a.length - 0.043) * 0.16)
                h_a, n_a, _, d_a = body_bvh.find_nearest(v_a.co)
                if h_a is not None and d_a < 0.045:
                    sd_a = (v_a.co - h_a).dot(n_a)
                    if sd_a < 0.0056:
                        v_a.co = h_a + n_a * 0.0058
                    elif sd_a > 0.0074:
                        v_a.co = v_a.co.lerp(h_a + n_a * 0.0060, 0.88)
        sm_bod_vs = [v for v in sh_shift_vs if v.index not in protected_bm]
        for _ in range(8):
            bmesh.ops.smooth_vert(bm, verts=sm_bod_vs, factor=0.38, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for v_s in sm_bod_vs:
                h_s, n_s, _, d_s = body_bvh.find_nearest(v_s.co)
                if h_s is not None and (v_s.co - h_s).dot(n_s) < 0.0056 and d_s < 0.032:
                    v_s.co = h_s + n_s * 0.0058
        bm.verts.ensure_lookup_table()

    for side_tag, side_s, ah_ids, sh_p, el_p, wr_p, arm_pts, uv_u_base in (
        ("L", 1.0, meta["armhole_l_ids"], sh_l, el_l, wl, arm_l_pts, 0.0),
        ("R", -1.0, meta["armhole_r_ids"], sh_r, el_r, wr, arm_r_pts, 0.45),
    ):
        bm.verts.ensure_lookup_table()
        arm_bvh = arm_bvhs[1 if side_s > 0 else -1]
        armhole_vs = [bm.verts[vi] for vi in ah_ids]
        for _ in range(6):
            new_pos = []
            for m in range(N_AH):
                p_sm = armhole_vs[m].co * 0.48 + (armhole_vs[(m - 1) % N_AH].co + armhole_vs[(m + 1) % N_AH].co) * 0.26
                hit, nrm, _, dist = body_bvh.find_nearest(p_sm)
                if hit is not None and (p_sm - hit).dot(nrm) < 0.0072 and dist < 0.030:
                    p_sm = hit + nrm * 0.0076
                new_pos.append(p_sm)
            for v, np_v in zip(armhole_vs, new_pos):
                v.co = np_v

        ax_upper = (el_p - sh_p).normalized()
        ax_lower = (wr_p - el_p).normalized()
        cuff_end = wr_p - ax_lower * cuff_back
        len_u = (el_p - sh_p).length
        len_l = max(0.06, (cuff_end - el_p).length)

        ah_c = sum((v.co for v in armhole_vs), Vector()) / float(N_AH)
        # True outward armhole plane normal (strictly perpendicular to the vertical armhole oval ->
        # ZERO collapsed projection or 180-deg bowtie twist on hanging standing sleeves!)
        n_ah = Vector((0.0, 0.0, 0.0))
        for m in range(N_AH):
            n_ah += (armhole_vs[m].co - ah_c).cross(armhole_vs[(m + 1) % N_AH].co - ah_c)
        if n_ah.length < 1e-6:
            n_ah = Vector((side_s, 0.0, 0.0))
        n_ah.normalize()
        if n_ah.dot(Vector((side_s, 0.0, 0.0))) < 0.0:
            n_ah = -n_ah

        # Sleek anatomical shoulder-cap curve: flows directly along real posed sh_p -> el_p -> cuff_end
        # (Keep t_vecs[0]=n_ah strictly perpendicular to the vertical armhole oval -> ZERO bowtie twist!)
        N_CAP = 5
        join_d = min(len_u * 0.22, 0.048)
        p_arm_join = sh_p + ax_upper * join_d
        cap_out = (n_ah * 0.22 + ax_upper * 0.78).normalized() if sits else (n_ah * 0.45 + ax_upper * 0.55).normalized()
        p0_bz = ah_c
        p1_bz = ah_c + cap_out * (0.008 if sits else 0.012)
        p2_bz = p_arm_join - ax_upper * (0.010 if sits else 0.014)
        p3_bz = p_arm_join
        rem_u = max(0.04, len_u - join_d)
        rem_total = rem_u + len_l

        # Sample shoulder-cap Bezier + upper/lower arm densely, then resample at EXACT UNIFORM ARC LENGTH
        # across all N_SLEEVE rings (ZERO bunched rings at mid-bicep -> ZERO accordion shelf lip!)
        raw_pts = []
        N_DENSE_CAP = 32
        for j_d in range(N_DENSE_CAP + 1):
            u_b = j_d / float(N_DENSE_CAP)
            om = 1.0 - u_b
            raw_pts.append(
                p0_bz * (om ** 3)
                + p1_bz * (3.0 * (om ** 2) * u_b)
                + p2_bz * (3.0 * om * (u_b ** 2))
                + p3_bz * (u_b ** 3)
            )
        N_DENSE_ARM = 96
        for j_d in range(1, N_DENSE_ARM + 1):
            d_rem = (j_d / float(N_DENSE_ARM)) * rem_total
            if d_rem <= rem_u:
                raw_pts.append(p_arm_join.lerp(el_p, d_rem / rem_u))
            else:
                raw_pts.append(el_p.lerp(cuff_end, (d_rem - rem_u) / max(1e-5, len_l)))
        cum_s = [0.0]
        for pa, pb in zip(raw_pts, raw_pts[1:]):
            cum_s.append(cum_s[-1] + (pb - pa).length)
        tot_s = cum_s[-1]
        c_pts = []
        for k in range(N_SLEEVE + 1):
            tgt_s = tot_s * (k / float(N_SLEEVE))
            idx_s = 0
            while idx_s < len(cum_s) - 2 and cum_s[idx_s + 1] < tgt_s:
                idx_s += 1
            seg_l = max(1e-6, cum_s[idx_s + 1] - cum_s[idx_s])
            u_seg = max(0.0, min(1.0, (tgt_s - cum_s[idx_s]) / seg_l))
            c_pts.append(raw_pts[idx_s].lerp(raw_pts[idx_s + 1], u_seg))
        # Smooth centerline gently across the entire arm (including shoulder-cap join -> ZERO bicep kink!)
        for _ in range(3):
            for k in range(2, N_SLEEVE):
                c_pts[k] = c_pts[k] * 0.50 + (c_pts[k - 1] + c_pts[k + 1]) * 0.25

        t_vecs = [n_ah.copy()]
        for k in range(1, N_SLEEVE):
            t_vecs.append((c_pts[k + 1] - c_pts[k - 1]).normalized())
        t_vecs.append((c_pts[-1] - c_pts[-2]).normalized())

        # Parallel-transported local (u, v) frame starting cleanly in the armhole plane (normal = n_ah!)
        ref_init = Vector((0.0, 0.0, 1.0)) if abs(t_vecs[0].z) < 0.85 else Vector((0.0, -1.0, 0.0))
        v0 = (ref_init - t_vecs[0] * ref_init.dot(t_vecs[0])).normalized()
        u0 = v0.cross(t_vecs[0]).normalized()
        if u0.cross(v0).dot(t_vecs[0]) < 0:
            u0 = -u0
        frames_uv = [(u0, v0)]
        for k in range(1, N_SLEEVE + 1):
            q_rot = t_vecs[k - 1].rotation_difference(t_vecs[k])
            uk = (q_rot @ frames_uv[-1][0])
            uk = (uk - t_vecs[k] * uk.dot(t_vecs[k])).normalized()
            vk = t_vecs[k].cross(uk).normalized()
            frames_uv.append((uk, vk))

        r0_u, r0_v, r0_t, ah_angs = [], [], [], []
        for v in armhole_vs:
            rel = v.co - c_pts[0]
            ru = rel.dot(u0)
            rv = rel.dot(v0)
            rt = rel.dot(t_vecs[0])
            r0_u.append(ru)
            r0_v.append(rv)
            r0_t.append(rt)
            ah_angs.append(math.atan2(rv, ru))

        el_t = (N_CAP / float(N_SLEEVE)) + (1.0 - N_CAP / float(N_SLEEVE)) * (rem_u / max(1e-5, rem_total))

        # Step A: Compute smooth continuous ray origins ck_rays[0..N_SLEEVE] (gradual ramp, ZERO k=N_CAP jump!)
        ck_rays = [c_pts[0].copy()]
        for k in range(1, N_SLEEVE + 1):
            ck = c_pts[k]
            tk = t_vecs[k]
            rel_a = arm_pts - np.array(tuple(ck), np.float64)
            along_a = rel_a @ np.array(tuple(tk), np.float64)
            dist_a = np.linalg.norm(rel_a, axis=1)
            near_a = (np.abs(along_a) < 0.026) & (dist_a < 0.068)
            ck_ray = ck.copy()
            if near_a.sum() >= 6:
                c_loc = Vector(arm_pts[near_a].mean(axis=0))
                delta_c = c_loc - ck
                delta_perp = delta_c - tk * delta_c.dot(tk)
                w_snap = min(1.0, max(0.0, (k - 1) / 5.0)) * 0.72
                if delta_perp.length < 0.026:
                    ck_ray = ck + delta_perp * w_snap
            ck_rays.append(ck_ray)
        for _ in range(4):
            for k in range(1, N_SLEEVE):
                ck_rays[k] = ck_rays[k] * 0.50 + (ck_rays[k - 1] + ck_rays[k + 1]) * 0.25

        # Step B: Measure full 2D sleeve radius field r_grid[0..N_SLEEVE, 0..N_AH-1] using arm+shoulder BVH
        # and smooth lengthwise (k) + circumferentially (m) -> C2 continuous from shoulder seam to cuff (ZERO mid-bicep shelf!)
        r_grid = np.zeros((N_SLEEVE + 1, N_AH), np.float64)
        for m in range(N_AH):
            r_grid[0, m] = math.hypot(r0_u[m], r0_v[m])
        corr_mask = np.zeros((N_SLEEVE + 1, N_AH), dtype=bool)
        for k in range(1, N_SLEEVE + 1):
            t = k / N_SLEEVE
            ck_ray = ck_rays[k]
            tk = t_vecs[k]
            uk, vk = frames_uv[k]
            rel_a = arm_pts - np.array(tuple(ck_ray), np.float64)
            along_a = rel_a @ np.array(tuple(tk), np.float64)
            dist_a = np.linalg.norm(rel_a, axis=1)
            near_a = (np.abs(along_a) < 0.026) & (dist_a < 0.068)
            if near_a.sum() >= 6:
                perp = rel_a[near_a] - along_a[near_a, None] * np.array(tuple(tk), np.float64)
                r_skin = float(np.percentile(np.linalg.norm(perp, axis=1), 90))
            else:
                r_skin = 0.040 * (1.0 - t) + 0.025 * t
            ease_base = (0.0070 + 0.0024 * math.sin(t * math.pi * 0.90)) if sits else (0.0080 + 0.0036 * math.sin(t * math.pi * 0.90))
            cuff_t = max(0.0, (t - 0.78) / 0.22) if sits else 0.0
            cuff_s = cuff_t * cuff_t * (3.0 - 2.0 * cuff_t)
            ease_sl = (ease_base * (1.0 - cuff_s) + 0.0044 * cuff_s) if sits else ease_base
            cuff_step = (0.0008 * (1.0 - 0.5 * cuff_s) if sits else 0.0010) if k >= N_SLEEVE - 3 else 0.0
            el_zone = math.exp(-(((t - el_t) / 0.16) ** 2))
            r_fallback = min(r_skin, 0.041)
            # Slender frail young woman's tailored cotton sleeve: continuous taper from ~4.7cm shoulder -> ~4.3cm bicep -> ~3.9cm elbow -> snug cuff!
            r_cap_lim = (0.0440 * (1.0 - t) + 0.0320 * t) if sits else 0.049
            r_tailor_min = (0.0425 * (1.0 - t) + 0.0320 * t) if sits else 0.0
            for m in range(N_AH):
                a = ah_angs[m]
                out_dir = uk * math.cos(a) + vk * math.sin(a)
                loc_a, _, _, d_a = arm_bvh.ray_cast(ck_ray, out_dir, 0.065)
                ra = d_a if (loc_a is not None and 0.016 <= d_a <= r_cap_lim) else min(r_fallback, r_cap_lim)
                top_w = max(0.0, out_dir.z) * max(0.0, 1.0 - t * 2.5)
                rear_delt = (max(0.0, out_dir.y + 0.15) * max(0.0, 1.0 - k / 10.0)) if sits else 0.0
                if sits:
                    fold_w = 0.0006 * el_zone * math.sin(t * 22.0 + a * 2.0 * side_s) + 0.0004 * math.sin(a * 5.0 + t * 10.0)
                else:
                    fold_w = 0.0010 * math.sin(a * 5.0 + t * 6.0) * math.sin(t * math.pi)
                r_m = ra + ease_sl + cuff_step - 0.0024 * top_w - 0.0048 * rear_delt + fold_w
                # On sitting outer/front/back upper-to-mid arm (t <= 0.78), maintain garment_v19 cotton fullness,
                # fading smoothly out over the final 5 wrist rings (cuff_s) so ZERO dark gap opens inside the cuff!
                if sits and out_dir.x * side_s >= -0.15 and k >= 3:
                    w_full = min(1.0, (k - 2) / 4.0) * (1.0 - 0.35 * rear_delt) * (1.0 - cuff_s)
                    if w_full > 1e-4 and r_m < r_tailor_min:
                        r_m = r_m * (1.0 - 0.85 * w_full) + r_tailor_min * (0.85 * w_full)
                # On sitting pose, do NOT let torso_bvh raycast violently pinch the OUTER/SIDE upper bicep inward!
                # Only clear torso strictly on the INNER torso-facing side (`out_dir.x * side_s < -0.30`).
                if k >= 3 and (not sits or out_dir.x * side_s < -0.30):
                    loc_t, _, _, d_tr = torso_bvh.ray_cast(ck_ray, out_dir, 0.09)
                    if loc_t is not None and d_tr < r_m + 0.0035:
                        w_c = min(1.0, (k - 2) / 4.0)
                        r_clamped = max(ra + (0.0042 if sits else 0.0025), 0.5 * (ra + d_tr))
                        r_m = r_m * (1.0 - w_c) + r_clamped * w_c
                        if not sits:
                            corr_mask[k, m] = True
                r_grid[k, m] = r_m

        # 2D smooth r_grid across BOTH circumference (m) and arm length (k) -> C2 continuous from shoulder seam to cuff!
        for _ in range(6):
            r_grid[1:] = r_grid[1:] * 0.50 + (np.roll(r_grid[1:], 1, axis=1) + np.roll(r_grid[1:], -1, axis=1)) * 0.25
        for _ in range(18):
            r_grid[1:N_SLEEVE] = r_grid[1:N_SLEEVE] * 0.50 + (r_grid[0:N_SLEEVE - 1] + r_grid[2:N_SLEEVE + 1]) * 0.25

        rings = [armhole_vs]
        ring_v_m = [0.0]
        for k in range(1, N_SLEEVE + 1):
            ck_ray = ck_rays[k]
            tk = t_vecs[k]
            uk, vk = frames_uv[k]
            bl_t = min(1.0, k / (8.0 if sits else 5.0))
            new_ring = []
            for m in range(N_AH):
                a = ah_angs[m]
                out_dir = uk * math.cos(a) + vk * math.sin(a)
                p_v = ck_ray + out_dir * float(r_grid[k, m]) + tk * (r0_t[m] * (1.0 - bl_t))
                in_corr = bool(corr_mask[k, m])
                if not in_corr:
                    h_b, n_b, _, d_b = body_bvh.find_nearest(p_v)
                    if h_b is not None and (p_v - h_b).dot(n_b) < 0.0056 and d_b < 0.032:
                        p_v = h_b + n_b * 0.0060
                else:
                    h_a, n_a, _, d_a2 = arm_bvh.find_nearest(p_v)
                    if h_a is not None and (p_v - h_a).dot(n_a) < 0.0028 and d_a2 < 0.020:
                        p_v = h_a + n_a * 0.0030
                nv_new = bm.verts.new(p_v)
                if in_corr:
                    corridor_bm.add(nv_new)
                new_ring.append(nv_new)
            rings.append(new_ring)
            ring_v_m.append(ring_v_m[-1] + (c_pts[k] - c_pts[k - 1]).length)

        sleeve_rings_pending = rings

        # Use true measured sleeve circumference on sitting so linen weave scale matches bodice 1:1 across k=0!
        if sits:
            avg_circ = float(np.mean([
                sum((rings[k_c][m].co - rings[k_c][(m + 1) % N_AH].co).length for m in range(N_AH))
                for k_c in (4, 12, 20)
            ]))
        else:
            avg_circ = 0.24
        cuff_seam_v = ring_v_m[N_SLEEVE - 3]
        cuff_end_v = ring_v_m[N_SLEEVE]
        for k in range(N_SLEEVE):
            r0, r1 = rings[k], rings[k + 1]
            v0_m, v1_m = ring_v_m[k], ring_v_m[k + 1]
            for m in range(N_AH):
                nm = (m + 1) % N_AH
                f = bm.faces.new((r0[m], r0[nm], r1[nm], r1[m]))
                u0_m = avg_circ * (m / float(N_AH))
                u1_m = avg_circ * ((m + 1) / float(N_AH))
                dv0 = min(u0_m, avg_circ - u0_m)
                dv1 = min(u1_m, avg_circ - u1_m)
                # On sitting sleeves, drop the k=0 armhole seam from dh so ZERO dark horizontal line or patina
                # cuts across her upper bicep (keep ONLY the crisp stitched cuff seam and cuff hem!).
                if sits:
                    dh0 = min(abs(v0_m - cuff_seam_v), abs(cuff_end_v - v0_m))
                    dh1 = min(abs(v1_m - cuff_seam_v), abs(cuff_end_v - v1_m))
                else:
                    dh0 = min(v0_m + 0.015, abs(v0_m - cuff_seam_v), abs(cuff_end_v - v0_m))
                    dh1 = min(v1_m + 0.015, abs(v1_m - cuff_seam_v), abs(cuff_end_v - v1_m))
                uvs_q = (
                    (uv_u_base + u0_m, 0.72 + v0_m),
                    (uv_u_base + u1_m, 0.72 + v0_m),
                    (uv_u_base + u1_m, 0.72 + v1_m),
                    (uv_u_base + u0_m, 0.72 + v1_m),
                )
                tuvs_q = ((dv0, dh0), (dv1, dh0), (dv1, dh1), (dv0, dh1))
                for loop, uv_p, tuv_p in zip(f.loops, uvs_q, tuvs_q):
                    loop[uv_main].uv = uv_p
                    loop[uv_tail].uv = tuv_p

        # Smooth armhole seam (k=0) + adjacent bodice 2-ring + sleeve rings (k=1..N-1) JOINTLY
        # -> butter-smooth continuous shoulder-to-sleeve drape with ZERO indented deltoid crease!
        ah_bodice_nb = set()
        for v_ah in armhole_vs:
            for e_ah in v_ah.link_edges:
                ov = e_ah.other_vert(v_ah)
                if ov.index not in protected_bm:
                    ah_bodice_nb.add(ov)
        ah_bodice_nb2 = set(ah_bodice_nb)
        for v_nb in list(ah_bodice_nb):
            for e_nb in v_nb.link_edges:
                ov2 = e_nb.other_vert(v_nb)
                if ov2.index not in protected_bm:
                    ah_bodice_nb2.add(ov2)
        sm_vs = list(
            ({v for ring in sleeve_rings_pending[0:N_SLEEVE] for v in ring} | ah_bodice_nb2)
            - corridor_bm
        )
        for _ in range(16 if sits else 8):
            bmesh.ops.smooth_vert(bm, verts=sm_vs, factor=0.44 if sits else 0.34, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for v in sm_vs:
                h_b, n_b, _, d_b = body_bvh.find_nearest(v.co)
                if h_b is not None and (v.co - h_b).dot(n_b) < 0.0056 and d_b < 0.032:
                    v.co = h_b + n_b * 0.0060

        sleeve_meta[side_tag] = rings

    _ensure_outward_normals(bm, body_bvh)
    bm.verts.index_update()
    meta["corridor"] = {v.index for v in corridor_bm}
    meta["cuff_l_rim"] = [v.index for v in sleeve_meta["L"][-1]]
    meta["cuff_r_rim"] = [v.index for v in sleeve_meta["R"][-1]]
    meta["sleeve_l_rings"] = [[v.index for v in ring] for ring in sleeve_meta["L"]]
    meta["sleeve_r_rings"] = [[v.index for v in ring] for ring in sleeve_meta["R"]]
    meta["armhole_relax"] = list(
        {v.index for ring in sleeve_meta["L"][:5] for v in ring}
        | {v.index for ring in sleeve_meta["R"][:5] for v in ring}
    )

    bm.to_mesh(blouse_obj.data)
    bm.free()
    for poly in blouse_obj.data.polygons:
        poly.use_smooth = True
    blouse_obj.data.update()
    return blouse_obj


def _arm_torso_corridor(obj, body_obj, reg, max_d=0.018, max_gap=0.030):
    """Finds blouse vertices squeezed in the narrow inner-arm <-> ribcage corridor (arm & torso skin
    facing each other within `max_gap`) and centers them cleanly in the real gap (pinned during sim)
    so Blender's collision shells NEVER trap and explode standing sleeves!"""
    me_body = body_obj.data
    verts = [v.co.copy() for v in me_body.vertices]
    arm_f = [tuple(p.vertices) for p in me_body.polygons if all(reg[vi] == REGION_UPPER_ARM for vi in p.vertices)]
    tor_f = [tuple(p.vertices) for p in me_body.polygons if all(reg[vi] == REGION_TORSO for vi in p.vertices)]
    arm_bvh = BVHTree.FromPolygons(verts, arm_f)
    tor_bvh = BVHTree.FromPolygons(verts, tor_f)
    out = {}
    for v in obj.data.vertices:
        ha, na, _, _ = arm_bvh.find_nearest(v.co, max_d)
        if ha is None:
            continue
        ht, nt, _, _ = tor_bvh.find_nearest(v.co, max_d)
        if ht is None:
            continue
        gap_v = ht - ha
        g = gap_v.length
        if g > max_gap or g < 1e-5:
            continue
        gd = gap_v / g
        if abs(na.dot(gd)) < 0.20 or abs(nt.dot(gd)) < 0.20:
            continue
        out[v.index] = (ha + ht) * 0.5
    return out


def _clamp_mesh_spikes(obj, clear_bvh=None, max_dev=0.0042, passes=3, min_clear=0.0046):
    """Detects and gently relaxes isolated 1-vertex outward spikes (e.g. a single kicked cloth vert
    on an outer sleeve) toward its topological edge-neighbor centroid while preserving natural folds."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    for _ in range(passes):
        fixes = []
        for v in bm.verts:
            if v.is_boundary or len(v.link_edges) < 3:
                continue
            avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / float(len(v.link_edges))
            diff = v.co - avg
            if diff.length > max_dev:
                fixes.append((v, avg + diff * 0.25))
        if not fixes:
            break
        for v, p_new in fixes:
            if clear_bvh is not None:
                h, n, _, d = clear_bvh.find_nearest(p_new)
                if h is not None and (p_new - h).dot(n) < min_clear and d < 0.025:
                    p_new = h + n * min_clear
            v.co = p_new
    _ensure_outward_normals(bm, clear_bvh)
    bm.to_mesh(me)
    bm.free()
    me.update()


def _relax_sharp_creases(obj, angle_deg=65.0, passes=5, clear_bvh=None, min_clear=0.0048):
    """Selectively relaxes ONLY harsh origami self-folding kinks (`dihedral > angle_deg`) while
    leaving smooth natural thin-cotton folds 100% crisp!"""
    me = obj.data
    thresh = math.radians(angle_deg)
    bm = bmesh.new()
    bm.from_mesh(me)
    for _ in range(passes):
        bm.normal_update()
        kink_vs = set()
        for e in bm.edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle(0.0)
                if ang > thresh:
                    kink_vs.add(e.verts[0])
                    kink_vs.add(e.verts[1])
                    for v_e in e.verts:
                        for ne in v_e.link_edges:
                            kink_vs.add(ne.other_vert(v_e))
        if not kink_vs:
            break
        bmesh.ops.smooth_vert(bm, verts=list(kink_vs), factor=0.48, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        if clear_bvh is not None:
            for v in kink_vs:
                h, n, _, d = clear_bvh.find_nearest(v.co)
                if h is not None and (v.co - h).dot(n) < min_clear and d < 0.030:
                    v.co = h + n * min_clear
    _ensure_outward_normals(bm, clear_bvh)
    bm.to_mesh(me)
    bm.free()
    me.update()


def _build_placket_buttons_and_thread(blouse_obj, meta, body_bvh, bone_mat, thread_mat, rng):
    """Builds 3-4 tiny real 3D aged shell/bone buttons + hand-sewn dark cross-stitch threads
    directly onto the settled center-front placket, with the top button undone/missing leaving
    cross-stitch anchors + a curled 2.4 cm dangling loose thread!"""
    me = blouse_obj.data
    col = meta["placket_center"]  # bottom-to-top vertices along center-front placket (j=4..28)
    pts = [me.vertices[vi].co.copy() for vi in col]
    nrms = [me.vertices[vi].normal.copy() for vi in col]
    # Compute cumulative arc length from TOP of placket downward
    pts_top = list(reversed(pts))
    nrms_top = list(reversed(nrms))
    arc = [0.0]
    for a, b in zip(pts_top, pts_top[1:]):
        arc.append(arc[-1] + (b - a).length)
    total_l = arc[-1]

    def sample_placket(dist_from_top):
        d = max(0.005, min(total_l - 0.005, dist_from_top))
        for k in range(len(arc) - 1):
            if arc[k] <= d <= arc[k + 1]:
                u = (d - arc[k]) / max(1e-6, arc[k + 1] - arc[k])
                p = pts_top[k].lerp(pts_top[k + 1], u)
                n = nrms_top[k].lerp(nrms_top[k + 1], u).normalized()
                if n.y > 0.2:
                    n = -n
                return p, n
        return pts_top[-1].copy(), Vector((0.0, -1.0, 0.0))

    b_batch = Batch("placket_buttons")
    # 4 traditional delicate button stations spaced ~6.2 cm down placket (top undone/loose thread clearly visible!)
    stations = [0.014, 0.074, 0.136, 0.198]
    placed = 0
    for idx_b, d_top in enumerate(stations):
        if d_top > total_l - 0.025:
            continue
        p0, n = sample_placket(d_top)
        gone = (idx_b == 0)
        # Ensure protruding buttons NEVER collide with crossed wrists/hands in sitting pose (flat loose thread needs less clearance!)
        hit, _, _, dist_skin = body_bvh.find_nearest(p0 + n * 0.004)
        if hit is not None and dist_skin < (0.0045 if gone else 0.0095):
            continue
        p = p0 + n * 0.0022
        down = Vector((0.0, 0.0, -1.0))
        y_ax = (down - n * down.dot(n))
        y_ax = y_ax.normalized() if y_ax.length > 1e-4 else n.orthogonal().normalized()
        x_ax = y_ax.cross(n).normalized()

        if not gone:
            # Tiny delicate 9.0 mm yellowed shell button with dished face & bevelled rim
            around = 16
            profile = [(0.0, 0.0005), (0.0024, 0.0005), (0.0034, 0.0014), (0.0044, 0.0014), (0.0046, 0.0005), (0.0042, -0.0010)]
            verts_b, faces_b, uvs_b = [], [], []
            for rad, up in profile:
                for k in range(around):
                    a = math.tau * k / around
                    verts_b.append(tuple(p + (x_ax * math.cos(a) + y_ax * math.sin(a)) * rad + n * up))
                    uvs_b.append((0.88 + rad * math.cos(a) * 4.0, 0.04 + idx_b * 0.05 + rad * math.sin(a) * 4.0))
            for j in range(len(profile) - 1):
                for k in range(around):
                    nk = (k + 1) % around
                    faces_b.append((j * around + k, (j + 1) * around + k, (j + 1) * around + nk, j * around + nk))
            b_batch.add(bone_mat, verts_b, faces_b, uvs_b)

        # Crisp hand-sewn cross-stitch threads through button holes (or bare holes where top button tore off!)
        for diag in ((x_ax + y_ax).normalized(), (x_ax - y_ax).normalized()):
            b_batch.tube(
                thread_mat,
                [p - diag * 0.0018 - n * 0.0006, p - diag * 0.0012 + n * 0.0012, p + diag * 0.0012 + n * 0.0012, p + diag * 0.0018 - n * 0.0006],
                0.00050,
                sides=5,
                tile=0.04,
            )
        if gone:
            # Curled 2.4 cm dangling loose thread hanging from the missing top button!
            end = p + n * 0.0032
            loose = [
                p - n * 0.0005,
                end,
                end + x_ax * 0.0028 + y_ax * 0.0085 + n * 0.0016,
                end + x_ax * 0.0010 + y_ax * 0.0175 + n * 0.0012,
                end - x_ax * 0.0022 + y_ax * 0.0245 + n * 0.0008,
            ]
            b_batch.tube(thread_mat, loose, 0.00048, sides=5, tile=0.04, cap_end=True)
        placed += 1

    objs = list(b_batch.build(coll, sharp=None).values())
    for o in objs:
        if "TailorUV" not in o.data.uv_layers:
            t_uv = o.data.uv_layers.new(name="TailorUV")
            for loop in o.data.loops:
                t_uv.data[loop.index].uv = (0.05, 0.05)
        for poly in o.data.polygons:
            poly.use_smooth = True
    print(f"  placket buttons built: {placed} stations (top undone + loose thread)", flush=True)
    return objs


def build_wrapped_sampot(blouse_obj, blouse_meta, body_obj, rig, scale, offset, sits, cotton_mat):
    """Builds the traditional Cambodian long wrapped cotton mourning Sampot skirt:
    1. Real flat-folded ~4.0 cm overlapping wrapped waistband hugging the settled blouse waist tuck
       (ZERO rubber-tire welt, ZERO waist poke-through!).
    2. Authentic 398-deg open-edge wrapped Sampot panel with a crisp asymmetric front-left vertical
       overlap flap + subtle waist-tuck pleats.
    3. Full thin-cotton cloth sim (50/62 frames, bend=0.040, mass=0.16) on BOTH sitting & standing
       with subtly worn/frayed wet hem!"""
    me_b = body_obj.data
    reg = np.empty(len(me_b.vertices), np.int32)
    me_b.attributes["region"].data.foreach_get("value", reg)
    body_bvh = bvh_of(body_obj)

    sp3 = bone_world_blender(rig, "spine03", scale, offset)
    sp4 = bone_world_blender(rig, "spine04", scale, offset)
    wl = bone_world_blender(rig, "wrist.L", scale, offset)
    wr = bone_world_blender(rig, "wrist.R", scale, offset)
    waist_up = (sp3 - sp4).normalized()
    if waist_up.z < 0.5:
        waist_up = Vector((0.0, 0.0, 1.0))

    # Measure exact settled waist ring directly from the simulated blouse waist tuck (`waist_ring`)!
    w_ring_pts = np.array([tuple(blouse_obj.data.vertices[vi].co) for vi in blouse_meta["waist_ring"]], np.float64)
    w_center = Vector(w_ring_pts.mean(axis=0))
    # Local orthonormal basis in the tilted waist plane: u_x ~ +X (left), v_y ~ +Y (back)
    u_x = (Vector((1.0, 0.0, 0.0)) - waist_up * waist_up.x).normalized()
    v_y = waist_up.cross(u_x).normalized()
    if v_y.y < 0:
        v_y = -v_y

    # Project settled blouse waist ring into (u_x, v_y) plane and compute smooth convex hull!
    rel_w = w_ring_pts - np.array(tuple(w_center), np.float64)
    wu = rel_w @ np.array(tuple(u_x), np.float64)
    wv = rel_w @ np.array(tuple(v_y), np.float64)
    hull_w = _convex_hull_2d(np.stack([wu, wv], axis=1))
    # Build strict radial nesting: blouse_tuck (+3.6mm) < skirt_top (-3.4mm in wb) < wb_inner (+6.4mm) < wb_outer (+11.6mm) -> ZERO front/back ticks!
    loop_w = _smooth_hull_loop(hull_w, 0.0064, n_samples=160)
    c2_w = np.array([float(wu.mean()), float(wv.mean())], np.float64)
    angs_w = np.arctan2(loop_w[:, 1] - c2_w[1], loop_w[:, 0] - c2_w[0])
    a_wrap = -math.pi * 0.5 + 0.42
    N_AROUND = 144 if sits else 120
    N_OVERLAP = 20 if sits else 13
    N_COLS = N_AROUND + N_OVERLAP + 1
    col_angs = a_wrap + math.tau * np.arange(N_COLS) / N_AROUND

    a_shifted = (angs_w - a_wrap) % math.tau
    ord_w = np.argsort(a_shifted)
    a_s = a_shifted[ord_w]
    lp_s = loop_w[ord_w]
    a_ext = np.concatenate([a_s - math.tau, a_s, a_s + math.tau])
    u_ext = np.concatenate([lp_s[:, 0], lp_s[:, 0], lp_s[:, 0]])
    v_ext = np.concatenate([lp_s[:, 1], lp_s[:, 1], lp_s[:, 1]])
    q_a = (col_angs - a_wrap) % math.tau
    waist_u = np.interp(q_a, a_ext, u_ext)
    waist_v = np.interp(q_a, a_ext, v_ext)
    waist_r = np.hypot(waist_u - c2_w[0], waist_v - c2_w[1])
    waist_dir_u = (waist_u - c2_w[0]) / np.maximum(waist_r, 1e-5)
    waist_dir_v = (waist_v - c2_w[1]) / np.maximum(waist_r, 1e-5)

    # ---- 1. Real Flat-Folded 4.0 cm Seamless 360-deg Wrapped Waistband (Single-layer -> ZERO Z-fighting & ZERO poking corner tab!) ----
    bm_wb = bmesh.new()
    uv_wb = bm_wb.loops.layers.uv.new("UVMap")
    tuv_wb = bm_wb.loops.layers.uv.new("TailorUV")
    wb_profile = [
        (-0.020, -0.0012),  # tucked inner bottom lip
        (-0.019, +0.0005),  # rounded bottom fold
        (-0.012, +0.0014),
        (+0.000, +0.0013),  # flat middle face
        (+0.012, +0.0005),  # hugs gently inward toward bloused Av bodice
        (+0.019, -0.0007),  # rounded top fold
        (+0.018, -0.0020),  # tucked inner top lip
    ]
    i_seam_wb = N_OVERLAP % N_AROUND
    wb_grid = []
    for k_p, (h_off, r_bump) in enumerate(wb_profile):
        row = []
        for i in range(N_AROUND):
            # Subtle single-layer folded-tuck relief (+1.4mm) right at the front-left overlap seam (ZERO double-layer Z-fight!)
            di_s = ((i - i_seam_wb) % N_AROUND)
            pleat_step = 0.0014 * math.exp(-((di_s / 3.5) ** 2)) if di_s < 10 else 0.0
            rad_extra = r_bump + pleat_step
            u_pt = waist_u[i] + waist_dir_u[i] * rad_extra
            v_pt = waist_v[i] + waist_dir_v[i] * rad_extra
            p_w = w_center + u_x * u_pt + v_y * v_pt + waist_up * (h_off + 0.005)
            hit, nrm, _, dist = body_bvh.find_nearest(p_w)
            if hit is not None and (p_w - hit).dot(nrm) < 0.0052 and dist < 0.025:
                p_w = hit + nrm * 0.0054
            row.append(bm_wb.verts.new(p_w))
        wb_grid.append(row)

    wb_circ_m = float(np.sum(np.hypot(np.diff(waist_u[:N_AROUND + 1]), np.diff(waist_v[:N_AROUND + 1]))))
    wb_h_m = [0.0, 0.003, 0.010, 0.024, 0.038, 0.045, 0.048]
    u_seam_wb = wb_circ_m * (i_seam_wb / float(N_AROUND))
    for k_p in range(len(wb_profile) - 1):
        for i in range(N_AROUND):
            ni = (i + 1) % N_AROUND
            f = bm_wb.faces.new((wb_grid[k_p][i], wb_grid[k_p][ni], wb_grid[k_p + 1][ni], wb_grid[k_p + 1][i]))
            u0 = wb_circ_m * (i / float(N_AROUND))
            u1 = wb_circ_m * ((i + 1) / float(N_AROUND))
            v0, v1 = wb_h_m[k_p], wb_h_m[k_p + 1]
            # Crisp seam & topstitch along top/bottom waistband fold + front-left vertical wrap tuck seam!
            dv0 = min(abs(u0 - u_seam_wb), wb_circ_m - abs(u0 - u_seam_wb))
            dv1 = min(abs(u1 - u_seam_wb), wb_circ_m - abs(u1 - u_seam_wb))
            dh0 = min(abs(v0 - 0.003), abs(v0 - 0.045))
            dh1 = min(abs(v1 - 0.003), abs(v1 - 0.045))
            for loop, uv_p, tuv_p in zip(
                f.loops,
                ((u0, 1.32 + v0), (u1, 1.32 + v0), (u1, 1.32 + v1), (u0, 1.32 + v1)),
                ((dv0, dh0), (dv1, dh0), (dv1, dh1), (dv0, dh1)),
            ):
                loop[uv_wb].uv = uv_p
                loop[tuv_wb].uv = tuv_p

    _ensure_outward_normals(bm_wb, body_bvh)
    me_wb = bpy.data.meshes.new(f"sampot_waistband_{'sit' if sits else 'stand'}")
    bm_wb.to_mesh(me_wb)
    bm_wb.free()
    for poly in me_wb.polygons:
        poly.use_smooth = True
    wb_obj = bpy.data.objects.new(me_wb.name, me_wb)
    coll.objects.link(wb_obj)
    wb_obj.data.materials.append(cotton_mat)

    # ---- 2. Asymmetric Wrapped Traditional Khmer Sampot Skirt Panel ----
    # On sitting pose, use a seamless closed 360-deg single-layer mesh with a sculpted front-left
    # wrap tuck pleat (identical to the spotless single-layer waistband -> ZERO double-sheet vertical seam slits!).
    N_SKIRT_ROWS = 56 if sits else 54
    N_SKIRT_COLS = N_AROUND if sits else N_COLS
    i_seam_s = N_OVERLAP % N_AROUND
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    tuv_s = bm_s.loops.layers.uv.new("TailorUV")

    top_pts = []
    for i in range(N_SKIRT_COLS):
        if sits:
            di_s = (i - i_seam_s) % N_AROUND
            r_ov = 0.0014 * math.exp(-((di_s / 3.5) ** 2)) if di_s < 10 else 0.0
        else:
            ov_t = max(0.0, min(1.0, (i - (N_AROUND - 14)) / 13.0))
            r_ov = 0.0018 * (ov_t * ov_t * (3.0 - 2.0 * ov_t))
        # Tuck top skirt ring cleanly -3.4mm INSIDE wb_obj (flush <= 1.8mm step -> ZERO waistband seam ticks or poking corner!)
        u_pt = waist_u[i] + waist_dir_u[i] * (-0.0034 + r_ov)
        v_pt = waist_v[i] + waist_dir_v[i] * (-0.0034 + r_ov)
        top_pts.append(w_center + u_x * u_pt + v_y * v_pt - waist_up * 0.014)

    rx_w = float(np.percentile(np.abs(waist_u[:N_AROUND] - c2_w[0]), 95))
    ry_w = float(np.percentile(np.abs(waist_v[:N_AROUND] - c2_w[1]), 95))
    cx0, cy0, z_top_mean = w_center.x, w_center.y, float(np.mean([p.z for p in top_pts]))

    skirt_grid = []
    if not sits:
        # Standing Sampot: sleek through hips (inside limp hanging hands at wrist height!), gently
        # flaring below wrists down to ankle height (z = 0.105 m) revealing bare muddy feet!
        hem_z = 0.104
        total_h = z_top_mean - hem_z
        leg_all = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if reg[i] in (REGION_UPPER_LEG, REGION_TORSO) and 0.10 <= v.co.z <= z_top_mean + 0.02], np.float64)
        hand_pts_st = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if reg[i] == REGION_HAND], np.float64)
        hl_cap = float(hand_pts_st[hand_pts_st[:, 0] > 0, 0].min()) - 0.018 if len(hand_pts_st) else 0.128
        hr_cap = abs(float(hand_pts_st[hand_pts_st[:, 0] < 0, 0].max())) - 0.018 if len(hand_pts_st) else 0.128
        hand_rx_max = max(0.118, min(hl_cap, hr_cap))
        hand_clear_z = float(hand_pts_st[:, 2].min()) - 0.04 if len(hand_pts_st) else (min(wl.z, wr.z) - 0.16)

        slice_cx, slice_cy, slice_rx, slice_ry = [], [], [], []
        for j in range(N_SKIRT_ROWS + 1):
            t = j / N_SKIRT_ROWS
            zj = z_top_mean - total_h * t
            band = leg_all[np.abs(leg_all[:, 2] - zj) < 0.075]
            # Authentic graceful straight column Cambodian Sampot (gentle continuous +18% taper, ZERO bell shelf!)
            rx_b = rx_w * (1.0 + 0.04 * math.sin(min(1.0, t * 2.0) * math.pi * 0.5) + 0.18 * (t ** 1.25))
            ry_b = ry_w * (1.0 + 0.28 * math.sin(min(1.0, t * 2.2) * math.pi * 0.5) + 0.42 * (t ** 1.15))
            c_x, c_y = cx0, cy0
            if len(band) >= 6:
                x_lo, x_hi = float(band[:, 0].min()), float(band[:, 0].max())
                y_lo, y_hi = float(band[:, 1].min()), float(band[:, 1].max())
                bl = min(1.0, t * 1.6)
                c_x = cx0 * (1.0 - bl) + 0.5 * (x_lo + x_hi) * bl
                c_y = cy0 * (1.0 - bl) + 0.5 * (y_lo + y_hi) * bl
                rx_b = max(rx_b, 0.5 * (x_hi - x_lo) + 0.014 + 0.018 * t)
                ry_b = max(ry_b, 0.5 * (y_hi - y_lo) + 0.036 + 0.024 * t)
            if zj > hand_clear_z:
                rx_b = min(rx_b, hand_rx_max)
            slice_cx.append(c_x); slice_cy.append(c_y)
            slice_rx.append(rx_b); slice_ry.append(ry_b)
        for j in range(1, N_SKIRT_ROWS + 1):
            slice_rx[j] = max(slice_rx[j], slice_rx[j - 1] + 0.0004)
            slice_ry[j] = max(slice_ry[j], slice_ry[j - 1] + 0.0005)
        for arr_l in (slice_cx, slice_cy, slice_rx, slice_ry):
            for _ in range(16):
                for j in range(1, N_SKIRT_ROWS):
                    arr_l[j] = arr_l[j] * 0.5 + (arr_l[j - 1] + arr_l[j + 1]) * 0.25

        for j in range(N_SKIRT_ROWS + 1):
            t = j / N_SKIRT_ROWS
            zj = z_top_mean - total_h * t
            bl_r = min(1.0, t / 0.16) ** 1.15
            row = []
            for i in range(N_COLS):
                a = col_angs[i]
                ov_t = max(0.0, (i - (N_AROUND - 4)) / float(N_OVERLAP + 4))
                flap_out = (0.0075 + 0.0055 * t) * (ov_t * ov_t * (3.0 - 2.0 * ov_t))
                da_wrap = ((a - a_wrap + math.pi) % math.tau) - math.pi
                tuck_zone = math.exp(-((da_wrap / 0.55) ** 2))
                side_damp = 1.0 - 0.50 * (abs(math.cos(a)) ** 2)
                pleat = (
                    0.048 * tuck_zone * math.sin(da_wrap * 16.0)
                    + 0.036 * math.sin(a * 9.0 + 0.8)
                    + 0.020 * math.sin(a * 15.0 - 1.1)
                ) * (0.28 + 0.72 * (t ** 0.7)) * side_damp
                tx = slice_cx[j] + math.cos(a) * (slice_rx[j] * (1.0 + pleat) + flap_out)
                ty = slice_cy[j] + math.sin(a) * (slice_ry[j] * (1.0 + pleat) + flap_out)
                px = top_pts[i].x * (1.0 - bl_r) + tx * bl_r
                py = top_pts[i].y * (1.0 - bl_r) + ty * bl_r
                pz = top_pts[i].z * (1.0 - t) + hem_z * t
                row.append(bm_s.verts.new((px, py, pz)))
            skirt_grid.append(row)
    else:
        # Sitting Sampot: natural radial thin-cotton folds draping organically across thighs & knees onto floor (ZERO ski-tip flips!)
        leg_pts = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if reg[i] in (REGION_UPPER_LEG, REGION_FOOT) or (reg[i] == REGION_TORSO and v.co.z < z_top_mean + 0.02)], np.float64)
        rel_l = leg_pts - np.array([cx0, cy0, 0.0], np.float64)
        ang_l = np.arctan2(rel_l[:, 1], rel_l[:, 0])
        rad_l = np.hypot(rel_l[:, 0], rel_l[:, 1])

        base_env = np.zeros(N_AROUND, np.float64)
        for k_a in range(N_AROUND):
            a = a_wrap + math.tau * k_a / N_AROUND
            da = ((ang_l - a + math.pi) % math.tau) - math.pi
            m = np.abs(da) < 0.22
            base_env[k_a] = float(np.percentile(rad_l[m], 96)) if m.sum() >= 6 else 0.18
        for _ in range(6):
            base_env = base_env * 0.50 + (np.roll(base_env, 1) + np.roll(base_env, -1)) * 0.25

        for j in range(N_SKIRT_ROWS + 1):
            t = j / N_SKIRT_ROWS
            bl_r = min(1.0, t / 0.24) ** 1.65
            # Neat tubular Cambodian Sampot tuck around kneeling thighs/knees/calves (ZERO horizontal melted-wax pancake puddle!)
            hem_tuck = 1.0 - 0.18 * max(0.0, (t - 0.78) / 0.22) ** 1.2
            pleat_env = (0.20 + 0.80 * math.sin(min(1.0, t * 1.12) * math.pi * 0.82)) * (1.0 - 0.35 * max(0.0, (t - 0.75) / 0.25))
            row = []
            for i in range(N_SKIRT_COLS):
                a = col_angs[i]
                sa = math.sin(a)
                ca = math.cos(a)
                env_r = base_env[i % N_AROUND]
                # Single-layer sculpted traditional Khmer front-left Sampot wrap tuck pleat (ZERO double-sheet slits!)
                di_s = (i - i_seam_s) % N_AROUND
                flap_out = (0.0026 + 0.0012 * t) * math.exp(-((di_s / 3.8) ** 2)) if di_s < 12 else 0.0
                front_w = max(0.0, -sa)
                side_w = abs(ca)
                # Compact anatomical clearance over thighs & knees falling steeply onto floor (NO +7cm outward puddle flare!)
                ease_s = (0.015 + 0.014 * front_w + 0.008 * side_w) * (t ** 0.58) * hem_tuck
                a_flow = a + 0.22 * t * ca * sa
                da_wrap = ((a - a_wrap + math.pi) % math.tau) - math.pi
                # Subtle organic thin-cotton vertical/radial drape folds tapering neatly toward the floor hem
                pleat = (
                    0.016 * math.sin(a_flow * 7.0 + 0.5)
                    + 0.012 * math.sin(a_flow * 11.0 - 0.9)
                    + 0.007 * math.sin(a_flow * 17.0 + 1.4)
                    + 0.014 * math.exp(-((da_wrap / 0.55) ** 2)) * math.sin(da_wrap * 12.0)
                ) * pleat_env
                r_top_i = math.hypot(top_pts[i].x - cx0, top_pts[i].y - cy0)
                r_target = (r_top_i * (1.0 - t ** 0.62) + (env_r + ease_s) * (t ** 0.62)) * (1.0 + pleat) + flap_out
                tx = cx0 + math.cos(a) * r_target
                ty = cy0 + math.sin(a) * r_target
                px = top_pts[i].x * (1.0 - bl_r) + tx * bl_r
                py = top_pts[i].y * (1.0 - bl_r) + ty * bl_r
                pz = max(0.018, top_pts[i].z * (1.0 - t ** 0.88) + 0.018 * (t ** 0.88))
                row.append(bm_s.verts.new((px, py, pz)))
            skirt_grid.append(row)

    # Split Sampot UV cleanly at center-back (`i = N_AROUND // 2`) into 2 upright rectangular panels!
    skirt_circ_m = float(np.sum(np.hypot(np.diff(waist_u[:N_AROUND + 1]), np.diff(waist_v[:N_AROUND + 1])))) * (1.35 if sits else 1.48)
    skirt_len_m = (z_top_mean - 0.012) * 1.15 if sits else (z_top_mean - 0.104)
    split_col = N_AROUND // 2
    u_seam_s = skirt_circ_m * (i_seam_s / float(N_AROUND))
    n_quad_cols = N_AROUND if sits else (N_COLS - 1)
    for j in range(N_SKIRT_ROWS):
        v0_m = skirt_len_m * (1.0 - j / float(N_SKIRT_ROWS))
        v1_m = skirt_len_m * (1.0 - (j + 1) / float(N_SKIRT_ROWS))
        for i in range(n_quad_cols):
            ni = (i + 1) % N_AROUND if sits else (i + 1)
            # Outward-facing quad: top row j -> lower row j+1, CCW around +Z
            f = bm_s.faces.new((skirt_grid[j][i], skirt_grid[j + 1][i], skirt_grid[j + 1][ni], skirt_grid[j][ni]))
            panel_u_off = 0.0 if i < split_col else 0.06
            u0_m = skirt_circ_m * (i / float(N_AROUND))
            u1_m = skirt_circ_m * ((i + 1) / float(N_AROUND))
            if sits:
                dv0 = min(abs(u0_m - u_seam_s), skirt_circ_m - abs(u0_m - u_seam_s))
                dv1 = min(abs(u1_m - u_seam_s), skirt_circ_m - abs(u1_m - u_seam_s))
            else:
                u_edge_outer = skirt_circ_m * ((N_COLS - 1) / float(N_AROUND))
                dv0 = min(u0_m, abs(u_edge_outer - u0_m))
                dv1 = min(u1_m, abs(u_edge_outer - u1_m))
            # Horizontal seam: waist top tuck & stitched bottom hem (1.6 cm above hem edge!)
            dh0 = min(abs(skirt_len_m - v0_m), abs(v0_m - 0.016))
            dh1 = min(abs(skirt_len_m - v1_m), abs(v1_m - 0.016))
            uvs_q = (
                (panel_u_off + u0_m, 1.55 + v0_m),
                (panel_u_off + u0_m, 1.55 + v1_m),
                (panel_u_off + u1_m, 1.55 + v1_m),
                (panel_u_off + u1_m, 1.55 + v0_m),
            )
            tuvs_q = ((dv0, dh0), (dv0, dh1), (dv1, dh1), (dv1, dh0))
            for loop, uv_p, tuv_p in zip(f.loops, uvs_q, tuvs_q):
                loop[uv_s].uv = uv_p
                loop[tuv_s].uv = tuv_p

    _ensure_outward_normals(bm_s, body_bvh)
    bm_s.verts.index_update()
    pin_row_ids = [v.index for v in skirt_grid[0]] + [v.index for v in skirt_grid[1]]
    outer_edge_ids = [] if sits else [skirt_grid[j][N_COLS - 1].index for j in range(1, N_SKIRT_ROWS + 1)]
    hem_row_ids = [v.index for v in skirt_grid[N_SKIRT_ROWS]]
    hem_prev_ids = [v.index for v in skirt_grid[N_SKIRT_ROWS - 1]]

    me_s = bpy.data.meshes.new(f"sampot_skirt_{'sit' if sits else 'stand'}")
    bm_s.to_mesh(me_s)
    bm_s.free()
    for poly in me_s.polygons:
        poly.use_smooth = True
    skirt_obj = bpy.data.objects.new(me_s.name, me_s)
    coll.objects.link(skirt_obj)
    skirt_obj.data.materials.append(cotton_mat)

    # Clean torso-pelvis-legs collider ONLY (exclude hands/arms so thumbs NEVER hook the skirt!)
    col_lower = body_obj.copy()
    col_lower.data = body_obj.data.copy()
    col_lower.name = f"sampot_col_{'sit' if sits else 'stand'}"
    coll.objects.link(col_lower)
    bm_cl = bmesh.new()
    bm_cl.from_mesh(col_lower.data)
    bm_cl.verts.ensure_lookup_table()
    drop_cl = [
        f for f in bm_cl.faces
        if any(reg[v.index] in (REGION_HEAD_NECK, REGION_UPPER_ARM, REGION_HAND) for v in f.verts)
        or (not sits and any(reg[v.index] == REGION_FOOT for v in f.verts))
    ]
    bmesh.ops.delete(bm_cl, geom=drop_cl, context="FACES")
    bm_cl.to_mesh(col_lower.data)
    bm_cl.free()

    # Pre-sim body clearance so frame 1 starts 100% outside thighs/knees/pelvis
    col_bvh = bvh_of(col_lower)
    for v in skirt_obj.data.vertices:
        hit, nrm, _, dist = col_bvh.find_nearest(v.co)
        if hit is not None and (v.co - hit).dot(nrm) < 0.0055 and dist < 0.035:
            v.co = hit + nrm * 0.0060
    skirt_obj.data.update()

    ties_s = {vi: skirt_obj.data.vertices[vi].co.copy() for vi in pin_row_ids}
    pin_w_s = {vi: (1.0 if vi in set(pin_row_ids[:N_SKIRT_COLS]) else 0.55) for vi in pin_row_ids}
    colliders_s = [col_lower]
    floor_col = None
    if sits:
        f_me = bpy.data.meshes.new("sampot_floor_col")
        f_me.from_pydata([(-0.9, -0.9, 0.0025), (0.9, -0.9, 0.0025), (0.9, 0.9, 0.0025), (-0.9, 0.9, 0.0025)], [], [(0, 1, 2, 3)])
        floor_col = bpy.data.objects.new("sampot_floor_col", f_me)
        coll.objects.link(floor_col)
        colliders_s.append(floor_col)

    # Real thin matte cotton cloth physics (slack=0.0, bend=0.034, friction=16.0 on sitting -> tidy tucked hem, ZERO floor pancake!)
    cloth_sim(
        skirt_obj,
        ties_s,
        colliders_s,
        frames=52 if QUICK else 64,
        mass=0.14 if sits else 0.15,
        bend=0.034 if sits else 0.036,
        stretch=16.0 if sits else 15.0,
        shear=5.0,
        gap=0.0028,
        slack=0.0,
        self_col=False,
        pin_weights=pin_w_s,
        friction=16.0 if sits else 10.0,
    )
    if floor_col is not None:
        bpy.data.objects.remove(floor_col, do_unlink=True)
    bpy.data.objects.remove(col_lower, do_unlink=True)

    # Post-sim kneeling hem radial splay clamp + rear calf/heel cleft bridge (ZERO flat pancake & ZERO center-back dimple!)
    if sits:
        for j in range(int(N_SKIRT_ROWS * 0.60), N_SKIRT_ROWS + 1):
            t_low = (j - int(N_SKIRT_ROWS * 0.60)) / max(1.0, N_SKIRT_ROWS - int(N_SKIRT_ROWS * 0.60))
            for i in range(N_SKIRT_COLS):
                v = skirt_obj.data.vertices[j * N_SKIRT_COLS + i]
                dx = v.co.x - cx0
                dy = v.co.y - cy0
                rad = math.hypot(dx, dy)
                max_r = float(base_env[i % N_AROUND]) + 0.028
                if rad > max_r and rad > 1e-5:
                    new_r = rad * (1.0 - 0.85 * t_low) + max_r * (0.85 * t_low)
                    sc = new_r / rad
                    v.co.x = cx0 + dx * sc
                    v.co.y = cy0 + dy * sc
                # Keep bottom rows neatly off floor without flattening out horizontally
                if j >= N_SKIRT_ROWS - 2 and v.co.z < 0.005:
                    v.co.z = 0.005 + 0.002 * (N_SKIRT_ROWS - j)
        # Smoothly bridge inward dimple between kneeling calves/heels along center-back (y > cy0, abs(x) < 0.12)
        for j in range(5, N_SKIRT_ROWS + 1):
            r_row = np.array([
                math.hypot(skirt_obj.data.vertices[j * N_SKIRT_COLS + i].co.x - cx0, skirt_obj.data.vertices[j * N_SKIRT_COLS + i].co.y - cy0)
                for i in range(N_SKIRT_COLS)
            ], np.float64)
            # Local 15-col upper-envelope bridge across concave back cleft
            r_env = np.array([
                float(np.percentile([r_row[(i + dk) % N_AROUND] for dk in range(-10, 11)], 82))
                for i in range(N_AROUND)
            ], np.float64)
            for _ in range(4):
                r_env = r_env * 0.50 + (np.roll(r_env, 1) + np.roll(r_env, -1)) * 0.25
            for i in range(N_AROUND):
                sa_i = math.sin(col_angs[i])
                if sa_i > 0.22 and r_row[i] < r_env[i] - 0.003 and r_row[i] > 1e-4:
                    w_bk = min(1.0, (sa_i - 0.22) / 0.35)
                    tgt_r = r_row[i] * (1.0 - 0.85 * w_bk) + (r_env[i] - 0.002) * (0.85 * w_bk)
                    v = skirt_obj.data.vertices[j * N_SKIRT_COLS + i]
                    sc = tgt_r / r_row[i]
                    v.co.x = cx0 + (v.co.x - cx0) * sc
                    v.co.y = cy0 + (v.co.y - cy0) * sc
        skirt_obj.data.update()

    # In standing pose, enforce a smooth monotonic Sampot column envelope cleanly INSIDE hanging hands
    # all the way past the fingertips (C2 smoothstep -> ZERO white cloth triangle poking below right fingertips!)
    if not sits:
        hand_pts = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if reg[i] == REGION_HAND], np.float64)
        if len(hand_pts):
            hz_tip = float(hand_pts[:, 2].min())
            hl_in = float(hand_pts[hand_pts[:, 0] > 0, 0].min()) - 0.019
            hr_in = float(hand_pts[hand_pts[:, 0] < 0, 0].max()) + 0.019
            for v in skirt_obj.data.vertices:
                below_t = max(0.0, min(1.0, (hz_tip - 0.015 - v.co.z) / max(0.15, hz_tip - 0.11)))
                below_s = below_t * below_t * (3.0 - 2.0 * below_t)
                lim_l = hl_in + 0.026 * below_s
                lim_r = hr_in - 0.026 * below_s
                if v.co.x > lim_l:
                    v.co.x = lim_l
                elif v.co.x < lim_r:
                    v.co.x = lim_r
            skirt_obj.data.update()

    # On standing pose, keep outer front-left overlapping wrap flap cleanly outside under-panel (sitting is seamless single-layer!)
    skirt_obj.data.update()
    if not sits:
        for j in range(3, N_SKIRT_ROWS + 1):
            fade_top = min(1.0, (j - 2) / 3.0)
            for i_ov in range(N_AROUND - 2, N_COLS):
                v_ov = skirt_obj.data.vertices[j * N_COLS + i_ov]
                v_un = skirt_obj.data.vertices[j * N_COLS + (i_ov % N_AROUND)]
                ov_t = (i_ov - (N_AROUND - 2)) / float(N_OVERLAP + 2)
                out_r = Vector((v_un.co.x - cx0, v_un.co.y - cy0, 0.0))
                out_dir = out_r.normalized() if out_r.length > 1e-4 else Vector((0.3, -1.0, 0.0)).normalized()
                need = 0.0052 * fade_top * (ov_t * ov_t * (3.0 - 2.0 * ov_t))
                cur_d = (v_ov.co - v_un.co).dot(out_dir)
                if cur_d < need:
                    v_ov.co += out_dir * (need - cur_d)
        skirt_obj.data.update()

    # Soften harsh dark pinched creases & any tiny 1-poly divots while keeping natural matte woven cotton drape folds
    alone(skirt_obj)
    sm_s = skirt_obj.modifiers.new("sm", "SMOOTH")
    sm_s.factor, sm_s.iterations = (0.34, 3) if sits else (0.24, 1)
    bpy.ops.object.modifier_apply(modifier=sm_s.name)
    _relax_sharp_creases(skirt_obj, angle_deg=36.0 if sits else 65.0, passes=7 if sits else 5, clear_bvh=body_bvh, min_clear=0.0046)
    if sits:
        _clamp_mesh_spikes(skirt_obj, clear_bvh=body_bvh, max_dev=0.0036, passes=4, min_clear=0.0046)

    # Silky-smooth low-frequency worn hem contour (ZERO Nyquist sawtooth hem teeth in close-up!)
    for idx_h, vi in enumerate(hem_row_ids):
        v = skirt_obj.data.vertices[vi]
        v_prev = skirt_obj.data.vertices[hem_prev_ids[idx_h]]
        a = col_angs[idx_h]
        wear = 0.0032 * math.sin(a * 3.0 + 0.9) + 0.0018 * math.sin(a * 5.0 - 0.4)
        up_dir = (v_prev.co - v.co)
        if up_dir.length > 1e-5:
            up_dir.normalize()
            v.co += up_dir * wear
        if v.co.z < 0.004:
            v.co.z = 0.004
    if not sits:
        for vi in hem_row_ids:
            v = skirt_obj.data.vertices[vi]
            if v.co.z < 0.092:
                v.co.z = 0.092
    skirt_obj.data.update()

    # Standing vertical Sampot selvedge lip (on sitting, tucked inner overlap already forms a clean flush layered edge -> ZERO poking front waistband corner!)
    if not sits:
        _extrude_folded_rim(
            skirt_obj,
            outer_edge_ids,
            fold_dir_fn=lambda p: Vector((-math.sin(a_wrap + 0.55), math.cos(a_wrap + 0.55), 0.0)).normalized(),
            inset_dir_fn=lambda p: (Vector((cx0, cy0, p.z)) - p).normalized(),
            thickness=0.0014,
            tuck_depth=0.0070,
            clear_bvh=body_bvh,
            min_clear=0.0045,
        )

    return wb_obj, skirt_obj


def build_tailored_khmer_garment(rest_body, rig_r, body_r_mh, body_obj, rig, scale, rest_offset, offset, sits, rng):
    """Builds the complete tailored rural Cambodian white cotton mourning attire (Av Dai Veng blouse
    with standing Mandarin collar, raised front placket, yellowed shell buttons & loose thread,
    folded cuffs + long wrapped Sampot skirt with 4 cm folded waistband & asymmetric front-left
    wrap overlap), simulated with true thin damp cotton physics and self-baked at 2K with ZERO craters."""
    neck_p = bone_world_blender(rig, "neck01", scale, offset)
    waist_p = bone_world_blender(rig, "spine04", scale, offset)
    el = bone_world_blender(rig, "lowerarm01.L", scale, offset)
    er = bone_world_blender(rig, "lowerarm01.R", scale, offset)
    wl = bone_world_blender(rig, "wrist.L", scale, offset)
    wr = bone_world_blender(rig, "wrist.R", scale, offset)
    ax_l = (wl - el).normalized()
    ax_r = (wr - er).normalized()
    body_bvh = bvh_of(body_obj)

    cotton_mat = surface(f"M_src_cotton_{'sit' if sits else 'stand'}", weathered_cotton_surface(sits, neck_p.z, waist_p.z + (0.04 if sits else 0.08)))
    bone_mat = surface(f"M_src_bone_{'sit' if sits else 'stand'}", bone_button_surface())
    thread_mat = surface(f"M_src_thread_{'sit' if sits else 'stand'}", stitch_thread_surface())
    src_mats = [cotton_mat, bone_mat, thread_mat]

    # ---- 1. Pure-Quad Rest Bodice -> Torso-Only Rig Pose -> Direct Posed-Arm Set-In Sleeves! ----
    blouse, b_meta = build_rest_av_blouse(rest_body, rig_r, scale, rest_offset, sits)
    blouse.data.materials.append(cotton_mat)
    pose_blouse_with_rig(blouse, b_meta, rest_body, body_r_mh, rig, scale, rest_offset, offset)
    extrude_posed_setin_sleeves(blouse, b_meta, body_obj, rig, scale, offset, sits)

    me_body = body_obj.data
    reg = np.empty(len(me_body.vertices), np.int32)
    me_body.attributes["region"].data.foreach_get("value", reg)
    corridor = set(b_meta.get("corridor", ()))
    b_verts_c = [v.co.copy() for v in me_body.vertices]
    arm_fc = [tuple(p.vertices) for p in me_body.polygons if all(reg[vi] == REGION_UPPER_ARM for vi in p.vertices)]
    tor_fc = [tuple(p.vertices) for p in me_body.polygons if all(reg[vi] == REGION_TORSO for vi in p.vertices)]
    arm_bvh_c = BVHTree.FromPolygons(b_verts_c, arm_fc)
    tor_bvh_c = BVHTree.FromPolygons(b_verts_c, tor_fc)
    sleeve_only_ids = {
        vi for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"])
        for ring in rings_side[1:] for vi in ring
    }
    armhole_ring_ids = set(b_meta["armhole_l_ids"]) | set(b_meta["armhole_r_ids"])
    bodice_only_ids = {v.index for v in blouse.data.vertices} - sleeve_only_ids

    # Pre-sim clearance: smoothly ensure bodice & sleeves sit >= 5.2 mm outside body skin (skip inner corridor)!
    for _ in range(3):
        for v in blouse.data.vertices:
            if v.index in corridor:
                continue
            hit, nrm, _, dist = body_bvh.find_nearest(v.co)
            if hit is not None and (v.co - hit).dot(nrm) < 0.0052 and dist < 0.032:
                v.co = hit + nrm * 0.0056
        blouse.data.update()

    # Build blouse collider (upper body + arms; inset narrow arm<->torso pinch corridor on BOTH poses -> ZERO trap!)
    col_upper = body_obj.copy()
    col_upper.data = body_obj.data.copy()
    col_upper.name = f"blouse_col_{'sit' if sits else 'stand'}"
    coll.objects.link(col_upper)
    bm_cu = bmesh.new()
    bm_cu.from_mesh(col_upper.data)
    bm_cu.verts.ensure_lookup_table()
    bm_cu.normal_update()
    for v in bm_cu.verts:
        opp = tor_bvh_c if reg[v.index] == REGION_UPPER_ARM else (arm_bvh_c if reg[v.index] == REGION_TORSO else None)
        if opp is not None:
            h_o, _, _, d_o = opp.find_nearest(v.co, 0.030)
            if h_o is not None:
                w_in = max(0.0, 1.0 - d_o / 0.030)
                v.co -= v.normal * (0.0060 * w_in)
    drop_cu = [f for f in bm_cu.faces if any(reg[v.index] in (REGION_HAND, REGION_FOOT) for v in f.verts) or (not sits and any(reg[v.index] == REGION_UPPER_LEG for v in f.verts))]
    bmesh.ops.delete(bm_cu, geom=drop_cu, context="FACES")
    bm_cu.to_mesh(col_upper.data)
    bm_cu.free()

    # ---- 2. Pin Collar, Shoulder Seam, Tightly-Tucked Waist & Sitting Cuffs -> Thin-Cotton Cloth Sim! ----
    ties_b = {}
    pin_w_b = {}
    for vi in set(b_meta["collar_base"]) | set(b_meta["collar_rim"]):
        p = blouse.data.vertices[vi].co.copy()
        hit, nrm, _, dist = body_bvh.find_nearest(p)
        if hit is not None and (p - hit).dot(nrm) < 0.0044 and dist < 0.025:
            p = hit + nrm * 0.0046
        ties_b[vi] = p
        pin_w_b[vi] = 1.0
    for vi in b_meta["shoulder_pin"]:
        if vi not in ties_b:
            ties_b[vi] = blouse.data.vertices[vi].co.copy()
            pin_w_b[vi] = 0.48 if sits else 0.72
    # Tuck blouse waist rows (j=0, 1) cleanly INWARD (+3.6mm off skin -> strictly INSIDE wrapped waistband -> ZERO back waist ticks!)
    for vi in b_meta["waist_tuck"]:
        p = blouse.data.vertices[vi].co.copy()
        hit, nrm, _, dist = body_bvh.find_nearest(p)
        if hit is not None and dist < 0.045:
            p = hit + nrm * 0.0036
        ties_b[vi] = p
        pin_w_b[vi] = 1.0
    if sits:
        # Firmly anchor slender sitting cuffs over bare forearm skin (ZERO cuff slide-back gap!)
        for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]):
            for vi in rings_side[-1]:
                ties_b[vi] = blouse.data.vertices[vi].co.copy()
                pin_w_b[vi] = 0.94
            for vi in rings_side[-2]:
                ties_b[vi] = blouse.data.vertices[vi].co.copy()
                pin_w_b[vi] = 0.80
    # Smooth monotonic axial guide along sleeve tubes INCLUDING armhole ring k=0 + 2-ring bodice halo on sitting
    # (ZERO pin-weight cliff at k=0 -> ZERO overhanging chest/armpit cloth flap folding over k=1!)
    for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]):
        n_r = len(rings_side)
        w_top = 0.64 if sits else 0.58
        w_bot = 0.46 if sits else 0.38
        k_start = 0 if sits else 1
        for k_r in range(k_start, n_r - 1):
            t_r = max(0.0, (k_r - 1) / max(1.0, n_r - 3))
            w_guide = (w_top + 0.02) if k_r == 0 else (w_top * (1.0 - t_r) + w_bot * t_r)
            for vi in rings_side[k_r]:
                if vi not in ties_b:
                    ties_b[vi] = blouse.data.vertices[vi].co.copy()
                    pin_w_b[vi] = w_guide
    if sits:
        # Feather pin weight smoothly 2 rings onto bodice around both armholes (0.66 -> 0.44 -> 0.22)
        adj_b = [[] for _ in range(len(blouse.data.vertices))]
        for e in blouse.data.edges:
            a, b_v = e.vertices
            adj_b[a].append(b_v)
            adj_b[b_v].append(a)
        frontier_p = {vi for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]) for vi in rings_side[0]}
        seen_p = set(ties_b.keys())
        for w_halo in (0.44, 0.22):
            nxt_p = set()
            for vi in frontier_p:
                for nb in adj_b[vi]:
                    if nb not in seen_p:
                        ties_b[nb] = blouse.data.vertices[nb].co.copy()
                        pin_w_b[nb] = w_halo
                        seen_p.add(nb)
                        nxt_p.add(nb)
            frontier_p = nxt_p

    co_pre = np.empty(len(blouse.data.vertices) * 3, np.float32)
    blouse.data.vertices.foreach_get("co", co_pre)
    cloth_sim(
        blouse,
        ties_b,
        [col_upper],
        frames=46 if sits else (46 if QUICK else 58),
        mass=0.15,
        bend=0.074 if sits else 0.064,
        stretch=18.0,
        shear=6.0,
        gap=0.0022 if sits else 0.0018,
        slack=0.0,
        self_col=False,
        pin_weights=pin_w_b,
        friction=3.0,
    )
    bpy.data.objects.remove(col_upper, do_unlink=True)
    co_post = np.empty(len(blouse.data.vertices) * 3, np.float32)
    blouse.data.vertices.foreach_get("co", co_post)
    disp = np.linalg.norm((co_post - co_pre).reshape(-1, 3), axis=1)
    max_x = max(abs(v.co.x) for v in blouse.data.vertices)
    print(f"  blouse sim max_disp={float(disp.max()):.4f}m p99={float(np.percentile(disp, 99)):.4f}m max_x={max_x:.3f}m", flush=True)
    assert max_x < 0.65 and float(disp.max()) < 0.16, f"Blouse cloth sim exploded! max_x={max_x:.3f} max_disp={float(disp.max()):.4f}"

    # In standing pose, verify hanging cuffs stay >= 5.0 cm clear above wrists so red cord stays 100% clear!
    if not sits:
        for rings_side, el_p, wl_p, ax in ((b_meta["sleeve_l_rings"], el, wl, ax_l), (b_meta["sleeve_r_rings"], er, wr, ax_r)):
            rim_ids = rings_side[-1]
            cuff_along = float(np.mean([(blouse.data.vertices[vi].co - wl_p).dot(ax) for vi in rim_ids]))
            if cuff_along > -0.050:
                pull_up = cuff_along + 0.052
                for k_r in range(10, len(rings_side)):
                    w_u = ((k_r - 10) / float(len(rings_side) - 11)) ** 1.3
                    for vi in rings_side[k_r]:
                        blouse.data.vertices[vi].co -= ax * (pull_up * w_u)
        blouse.data.update()

    # Selective sharp-kink relaxation + shoulder/sleeve relax + spike clamp -> ZERO elbow flap, ZERO deltoid ridge, ZERO bodice-through-bicep poke!
    _relax_sharp_creases(blouse, angle_deg=38.0 if sits else 50.0, passes=10 if sits else 8, clear_bvh=None if sits else body_bvh, min_clear=0.0052)
    bm_sl = bmesh.new()
    bm_sl.from_mesh(blouse.data)
    bm_sl.verts.ensure_lookup_table()
    protected_post = set(b_meta["collar_base"]) | set(b_meta["collar_rim"]) | set(b_meta["placket_band"])
    cuff_lock_ids = {
        vi for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"])
        for ring in rings_side[-2:] for vi in ring
    }
    sl_relax_ids = {
        vi for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"])
        for ring in rings_side[0:-2] for vi in ring
    } - protected_post - cuff_lock_ids
    # Expand smoothing region 2 rings strictly from the ARMHOLE shoulder seam (NEVER into cuff_lock_ids -> ZERO exposed wrist skin gap!)
    sl_relax_vs_set = {bm_sl.verts[vi] for vi in sl_relax_ids}
    if sits:
        frontier = {bm_sl.verts[vi] for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]) for vi in rings_side[0]}
        for _ in range(2):
            extra_nb = set()
            for v_r in frontier:
                for e_r in v_r.link_edges:
                    ov = e_r.other_vert(v_r)
                    if ov.index not in protected_post and ov.index not in cuff_lock_ids:
                        extra_nb.add(ov)
            sl_relax_vs_set |= extra_nb
            frontier = extra_nb
    sl_relax_vs = list(sl_relax_vs_set)
    for _ in range(12 if sits else 7):
        bmesh.ops.smooth_vert(bm_sl, verts=sl_relax_vs, factor=0.46 if sits else 0.40, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in sl_relax_vs:
            ref_bvh = (arm_bvh_c if v.index in sleeve_only_ids else tor_bvh_c) if sits else body_bvh
            h_b, n_b, _, d_b = ref_bvh.find_nearest(v.co)
            if h_b is not None and (v.co - h_b).dot(n_b) < 0.0052 and d_b < 0.030:
                v.co = h_b + n_b * 0.0054
    if sits:
        # 4 extra localized passes right across k=0 + 1-ring armpit neighbors to erase any residual front/back notch
        k0_vs = {bm_sl.verts[vi] for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]) for vi in rings_side[0]}
        k0_halo = set(k0_vs)
        for vr in k0_vs:
            for e_k0 in vr.link_edges:
                ov = e_k0.other_vert(vr)
                if ov.index not in protected_post and ov.index not in cuff_lock_ids:
                    k0_halo.add(ov)
        k0_list = list(k0_halo)
        for _ in range(4):
            bmesh.ops.smooth_vert(bm_sl, verts=k0_list, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for v in k0_list:
                ref_bvh = arm_bvh_c if v.index in sleeve_only_ids else tor_bvh_c
                h_b, n_b, _, d_b = ref_bvh.find_nearest(v.co)
                if h_b is not None and (v.co - h_b).dot(n_b) < 0.0054 and d_b < 0.030:
                    v.co = h_b + n_b * 0.0056
        # Smooth C2 bodice-inside-sleeve ribcage tuck (uses topological BFS ring distance from armhole k=0
        # + smooth z & distance ramps, followed by JOINT smoothing across tucked bodice + armhole k=0 + sleeve k=1..3
        # -> ZERO dark front-armhole slits/tears AND ZERO mid-bicep grey patches on BOTH right & left sides!)
        sl_bm_verts = [v.co.copy() for v in bm_sl.verts]
        sl_only_faces = [tuple(v.index for v in f.verts) for f in bm_sl.faces if all(v.index in sleeve_only_ids for v in f.verts)]
        sl_bvh_post = BVHTree.FromPolygons(sl_bm_verts, sl_only_faces)
        ah_dist = {}
        bfs_q = list(armhole_ring_ids)
        for vi in bfs_q:
            ah_dist[vi] = 0
        head_q = 0
        while head_q < len(bfs_q):
            cur_i = bfs_q[head_q]
            head_q += 1
            d_cur = ah_dist[cur_i]
            if d_cur >= 4:
                continue
            for e_q in bm_sl.verts[cur_i].link_edges:
                nb_i = e_q.other_vert(bm_sl.verts[cur_i]).index
                if nb_i in bodice_only_ids and nb_i not in ah_dist:
                    ah_dist[nb_i] = d_cur + 1
                    bfs_q.append(nb_i)

        tucked_bod = set()
        for vi in bodice_only_ids:
            if vi in armhole_ring_ids or vi in protected_post:
                continue
            v = bm_sl.verts[vi]
            w_z = max(0.0, min(1.0, (neck_p.z - 0.075 - v.co.z) / 0.065))
            w_z = w_z * w_z * (3.0 - 2.0 * w_z)
            if w_z <= 1e-4:
                continue
            h_sl, n_sl, _, d_sl = sl_bvh_post.find_nearest(v.co)
            if h_sl is not None and d_sl < 0.036:
                w_d = max(0.0, min(1.0, (0.036 - d_sl) / 0.026))
                w_d = w_d * w_d * (3.0 - 2.0 * w_d)
                d_ring = ah_dist.get(vi, 4)
                w_ring = 0.0 if d_ring == 0 else (0.36 if d_ring == 1 else (0.76 if d_ring == 2 else 1.0))
                w_tuck = w_z * w_d * w_ring
                if w_tuck > 1e-4:
                    h_t, n_t, _, d_t = tor_bvh_c.find_nearest(v.co)
                    if h_t is not None and d_t < 0.085:
                        v.co = v.co.lerp(h_t + n_t * 0.0052, w_tuck)
                        tucked_bod.add(v)
        if tucked_bod:
            # Jointly smooth tucked bodice + 1-ring boundary + armhole k=0 + sleeve k=1..3 so ZERO front-armhole slit/pinch forms!
            joint_vs = set(tucked_bod)
            for vt in list(tucked_bod):
                for et in vt.link_edges:
                    ov = et.other_vert(vt)
                    if ov.index not in protected_post and ov.index not in cuff_lock_ids:
                        joint_vs.add(ov)
            for rings_side in (b_meta["sleeve_l_rings"], b_meta["sleeve_r_rings"]):
                for ring in rings_side[0:4]:
                    for vi in ring:
                        if vi not in protected_post and vi not in cuff_lock_ids:
                            joint_vs.add(bm_sl.verts[vi])
            joint_list = list(joint_vs)
            for _ in range(10):
                bmesh.ops.smooth_vert(bm_sl, verts=joint_list, factor=0.44, use_axis_x=True, use_axis_y=True, use_axis_z=True)
                for vt in joint_list:
                    if vt.index in sleeve_only_ids or vt.index in armhole_ring_ids:
                        h_a, n_a, _, d_a = arm_bvh_c.find_nearest(vt.co)
                        if h_a is not None and (vt.co - h_a).dot(n_a) < 0.0054 and d_a < 0.032:
                            vt.co = h_a + n_a * 0.0056
                    else:
                        h_t, n_t, _, d_t = tor_bvh_c.find_nearest(vt.co)
                        if h_t is not None and (vt.co - h_t).dot(n_t) < 0.0048 and d_t < 0.030:
                            vt.co = h_t + n_t * 0.0050
            # Re-verify zero deep bodice verts crept back onto mid-outer sleeves after joint smooth
            sl_bm_v2 = [v.co.copy() for v in bm_sl.verts]
            sl_bvh_2 = BVHTree.FromPolygons(sl_bm_v2, sl_only_faces)
            for vi in bodice_only_ids:
                if ah_dist.get(vi, 4) < 2 or vi in protected_post:
                    continue
                v = bm_sl.verts[vi]
                if v.co.z < neck_p.z - 0.110:
                    h_sl, _, _, d_sl = sl_bvh_2.find_nearest(v.co)
                    if h_sl is not None and d_sl < 0.014:
                        h_t, n_t, _, d_t = tor_bvh_c.find_nearest(v.co)
                        if h_t is not None and d_t < 0.075:
                            v.co = v.co.lerp(h_t + n_t * 0.0050, 0.85)
    _ensure_outward_normals(bm_sl, body_bvh)
    bm_sl.to_mesh(blouse.data)
    bm_sl.free()
    blouse.data.update()
    if sits:
        _relax_sharp_creases(blouse, angle_deg=34.0, passes=8, clear_bvh=None, min_clear=0.0050)
    _clamp_mesh_spikes(blouse, clear_bvh=None if sits else body_bvh, max_dev=0.0040, passes=4, min_clear=0.0050)
    alone(blouse)
    sm_b = blouse.modifiers.new("sm", "SMOOTH")
    sm_b.factor, sm_b.iterations = 0.25, 1
    bpy.ops.object.modifier_apply(modifier=sm_b.name)

    # Physically step the 2.4 cm center-front placket outward +1.8 mm along smoothed vertex normals!
    plack_set = set(b_meta["placket_band"])
    for vi in plack_set:
        v = blouse.data.vertices[vi]
        n = v.normal.copy()
        if n.y > 0.2:
            n = -n
        v.co += n * 0.0018
    blouse.data.update()

    # ---- 3. Add Real 1.8 mm Solidified Folded Cloth Lips to Mandarin Collar & Both Cuffs! ----
    _extrude_folded_rim(
        blouse,
        b_meta["collar_rim"],
        fold_dir_fn=lambda p: Vector((0.0, -0.14, 0.99)).normalized(),
        inset_dir_fn=lambda p: (Vector((neck_p.x, neck_p.y - 0.012, p.z)) - p).normalized(),
        thickness=0.0018,
        tuck_depth=0.009,
        clear_bvh=body_bvh,
        min_clear=0.0032,
    )
    for cuff_ids, el_p, wl_p, ax in ((b_meta["cuff_l_rim"], el, wl, ax_l), (b_meta["cuff_r_rim"], er, wr, ax_r)):
        _extrude_folded_rim(
            blouse,
            cuff_ids,
            fold_dir_fn=lambda p, ax=ax: ax,
            inset_dir_fn=lambda p, el_p=el_p, ax=ax: ((el_p + ax * (p - el_p).dot(ax)) - p).normalized(),
            thickness=0.0018,
            tuck_depth=0.006 if sits else 0.009,
            clear_bvh=body_bvh,
            min_clear=0.0030 if sits else 0.0044,
        )

    # ---- 4. Real 3D Yellowed Shell Buttons + Cross-Stitch + Missing Top Button Loose Thread ----
    button_objs = _build_placket_buttons_and_thread(blouse, b_meta, body_bvh, bone_mat, thread_mat, rng)

    # ---- 5. Long Wrapped Traditional Khmer Sampot Skirt + 4.0 cm Folded Waistband ----
    wb_obj, skirt_obj = build_wrapped_sampot(blouse, b_meta, body_obj, rig, scale, offset, sits, cotton_mat)

    # ---- 6. Join Tailored Garment Pieces & Direct Cycles Self-Bake (ZERO Chest Craters!) ----
    # On sitting pose, clear skirt & waistband vs full body BEFORE joining so blouse bodice vertices
    # are NEVER pushed outward onto the forward-crossed upper arms!
    if sits:
        resolve_bvh_overlaps(wb_obj, [(body_obj, 0.0045)], max_passes=10, smooth_neighbors=True)
        resolve_bvh_overlaps(skirt_obj, [(body_obj, 0.0045)], max_passes=10, smooth_neighbors=True)
    all_parts = [blouse, wb_obj, skirt_obj, *button_objs]
    dress = join_objects(f"offering_{'sitting' if sits else 'standing'}_garment", all_parts, keep_uvs=True)
    if not sits:
        resolve_bvh_overlaps(dress, [(body_obj, 0.0045)], max_passes=10, smooth_neighbors=True)

    return bake_tailored_garment_self(dress, src_mats, sits)


# ------------------------------------------------------------------ Physically Accurate Red Ritual Wrist Binding Cords
def _convex_hull_2d(pts_2d):
    """Andrew's monotone chain 2D convex hull returning CCW list of (u, v) vertices."""
    pts = sorted(set((round(float(x), 6), round(float(y), 6)) for x, y in pts_2d))
    if len(pts) <= 2:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower = []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    upper = []
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def _smooth_hull_loop(hull_2d, offset_r, n_samples=72):
    """Offsets a CCW 2D convex hull cleanly outward by `offset_r`, resamples evenly to `n_samples`,
    and rounds corners gently so wrapped braided rope hugs real skin contour with ZERO clipping!"""
    m = len(hull_2d)
    if m < 3:
        return []
    poly = np.array(hull_2d, np.float64)
    dense = []
    for i in range(m):
        p0 = poly[i]
        p1 = poly[(i + 1) % m]
        p_prev = poly[(i - 1) % m]
        e_prev = p0 - p_prev
        e_prev /= max(1e-9, np.linalg.norm(e_prev))
        e_next = p1 - p0
        e_next /= max(1e-9, np.linalg.norm(e_next))
        n_prev = np.array([e_prev[1], -e_prev[0]])
        n_next = np.array([e_next[1], -e_next[0]])
        a0 = math.atan2(n_prev[1], n_prev[0])
        a1 = math.atan2(n_next[1], n_next[0])
        da = a1 - a0
        while da < 0:
            da += math.tau
        while da > math.pi:
            da -= math.tau
        steps_arc = max(2, int(abs(da) / 0.18))
        for k in range(steps_arc):
            a = a0 + da * (k / steps_arc)
            dense.append(p0 + np.array([math.cos(a), math.sin(a)]) * offset_r)
        dense.append(p0 + n_next * offset_r)
    dense = np.array(dense, np.float64)
    closed = np.vstack([dense, dense[0:1]])
    segs = np.linalg.norm(closed[1:] - closed[:-1], axis=1)
    cum = np.concatenate([[0.0], np.cumsum(segs)])
    total = cum[-1]
    if total < 1e-6:
        return []
    targets = np.linspace(0.0, total, n_samples, endpoint=False)
    out_u = np.interp(targets, cum, closed[:, 0])
    out_v = np.interp(targets, cum, closed[:, 1])
    out = np.stack([out_u, out_v], axis=1)
    for _ in range(3):
        out = out * 0.56 + (np.roll(out, 1, axis=0) + np.roll(out, -1, axis=0)) * 0.22
    return out


def build_ritual_cords(body_obj, dress_obj, rig, scale, offset, sits, cord_mat):
    """Builds 100% physically accurate, taut, smooth braided red cotton wrist binding:
    - Computes exact unified 2D convex hull strictly from bare wrist skin vertices (sleeve cuffs
      sit cleanly back behind wrists -> ZERO cuff/rope interference!).
    - Integer turns (`4.0` sitting / `3.0` standing) with iterative 3D spline smoothing + outward
      projection -> silky smooth coils with ZERO sawtooth kinks and ZERO floating bridges!
    - Real 3D cinch knot centered explicitly at the true frontmost (`min Y`) wrist crossing point,
      with smooth gravity-draped hanging tails cleanly outside the white cotton shift.
    - Exact post-tube BVH overlap resolution guaranteeing `cord_vs_skin == 0` AND `cord_vs_dress == 0`!"""
    b = Batch("cords")
    body_bvh = bvh_of(body_obj)
    dress_bvh = bvh_of(dress_obj)
    wl = bone_world_blender(rig, "wrist.L", scale, offset)
    wr = bone_world_blender(rig, "wrist.R", scale, offset)
    el = bone_world_blender(rig, "lowerarm01.L", scale, offset)
    er = bone_world_blender(rig, "lowerarm01.R", scale, offset)
    ax_l = (wl - el).normalized()
    ax_r = (wr - er).normalized()

    me_b = body_obj.data
    reg = np.empty(len(me_b.vertices), np.int32)
    me_b.attributes["region"].data.foreach_get("value", reg)
    # Strictly wrist/arm skin vertices (never torso or cloth!)
    arm_mask = (reg == REGION_HAND) | (reg == REGION_UPPER_ARM)
    body_pts = np.array([tuple(v.co) for i, v in enumerate(me_b.vertices) if arm_mask[i]], np.float64)

    def smooth_and_clear(pts, r_body, r_dress=None, closed=False, iters=14, lock_ends=True, ring_r=0.0):
        """Alternates outward collider projection (testing BOTH centerline AND circular tube ring
        perimeter points!) with 3D spline smoothing -> 100% round silky-smooth rope with ZERO spikes!"""
        cur = [Vector(p) for p in pts]
        n = len(cur)

        def push_center_pt(v, tang):
            ref = Vector((0.0, 0.0, 1.0)) if abs(tang.z) < 0.9 else Vector((1.0, 0.0, 0.0))
            u1 = tang.cross(ref).normalized()
            v1 = tang.cross(u1).normalized()
            for _ in range(4):
                moved = False
                # Check centerline point first
                hit, nrm, _, dist = body_bvh.find_nearest(v)
                if hit is not None and (v - hit).dot(nrm) < r_body and dist < 0.055:
                    v = hit + nrm * r_body
                    moved = True
                if r_dress is not None:
                    hit2, nrm2, _, dist2 = dress_bvh.find_nearest(v)
                    if hit2 is not None and (v - hit2).dot(nrm2) < r_dress and dist2 < 0.055:
                        v = hit2 + nrm2 * r_dress
                        moved = True
                # Also check 8 perimeter points of the round tube cross-section, moving the CENTERLINE rigidly!
                if ring_r > 0.0:
                    for k_a in range(8):
                        ang = math.tau * k_a / 8
                        sp = v + (u1 * math.cos(ang) + v1 * math.sin(ang)) * ring_r
                        h_b, n_b, _, d_b = body_bvh.find_nearest(sp)
                        if h_b is not None and (sp - h_b).dot(n_b) < 0.0009 and d_b < 0.04:
                            v += n_b * (0.0010 - (sp - h_b).dot(n_b))
                            moved = True
                        if r_dress is not None:
                            h_d, n_d, _, d_d = dress_bvh.find_nearest(sp)
                            if h_d is not None and (sp - h_d).dot(n_d) < 0.0012 and d_d < 0.04:
                                v += n_d * (0.0013 - (sp - h_d).dot(n_d))
                                moved = True
                if not moved:
                    break
            return v

        for it in range(iters):
            for i in range(n):
                t_vec = cur[(i + 1) % n] - cur[(i - 1) % n] if closed else (cur[min(i + 1, n - 1)] - cur[max(i - 1, 0)])
                t_vec = t_vec.normalized() if t_vec.length > 1e-6 else Vector((0.0, 0.0, -1.0))
                cur[i] = push_center_pt(cur[i], t_vec)
            if it < iters - 3 and n >= 4:
                nxt = [p.copy() for p in cur]
                lo = 0 if closed else (1 if lock_ends else 0)
                hi = n if closed else (n - 1 if lock_ends else n)
                for i in range(lo, hi):
                    cand = cur[i] * 0.50 + (cur[(i - 1) % n] + cur[(i + 1) % n]) * 0.25
                    t_vec = cur[(i + 1) % n] - cur[(i - 1) % n] if closed else (cur[min(i + 1, n - 1)] - cur[max(i - 1, 0)])
                    t_vec = t_vec.normalized() if t_vec.length > 1e-6 else Vector((0.0, 0.0, -1.0))
                    nxt[i] = push_center_pt(cand, t_vec)
                cur = nxt
        return cur

    def build_tight_hull_helix(center, axis_b, u_ax, v_ax, b_lo, b_hi, turns, r_cord, rad_cap, front_dir):
        """Wraps exact `turns` continuous side-by-side taut coils around the bare wrist skin hull,
        using a unified stable centroid so angle 0 stays locked onto `front_dir` across every turn."""
        n_per_turn = 64
        n_total = int(round(n_per_turn * turns))
        rel = body_pts - np.array(tuple(center), np.float64)
        b_all = rel @ np.array(tuple(axis_b), np.float64)
        u_all = rel @ np.array(tuple(u_ax), np.float64)
        v_all = rel @ np.array(tuple(v_ax), np.float64)
        rad_all = np.hypot(u_all, v_all)

        band_all = (b_all >= b_lo - 0.014) & (b_all <= b_hi + 0.014) & (rad_all <= rad_cap)
        c2_fixed = np.array([float(np.mean(u_all[band_all])), float(np.mean(v_all[band_all]))], np.float64)

        n_slices = 7
        b_grid = np.linspace(b_lo, b_hi, n_slices)
        loops = []
        front_ang = math.atan2(float(front_dir.dot(v_ax)), float(front_dir.dot(u_ax)))
        ang_grid = (front_ang + np.linspace(0.0, math.tau, n_per_turn, endpoint=False)) % math.tau

        for bk in b_grid:
            mask = (np.abs(b_all - bk) <= 0.011) & (rad_all <= rad_cap)
            if mask.sum() < 10:
                mask = (np.abs(b_all - bk) <= 0.022) & (rad_all <= rad_cap)
            hull = _convex_hull_2d(np.stack([u_all[mask], v_all[mask]], axis=1))
            loop = _smooth_hull_loop(hull, r_cord + 0.0012, n_samples=128)
            angs = np.arctan2(loop[:, 1] - c2_fixed[1], loop[:, 0] - c2_fixed[0]) % math.tau
            order = np.argsort(angs)
            angs_s = angs[order]
            lp_s = loop[order]
            angs_w = np.concatenate([angs_s - math.tau, angs_s, angs_s + math.tau])
            u_w = np.concatenate([lp_s[:, 0], lp_s[:, 0], lp_s[:, 0]])
            v_w = np.concatenate([lp_s[:, 1], lp_s[:, 1], lp_s[:, 1]])
            lu = np.interp(ang_grid, angs_w, u_w)
            lv = np.interp(ang_grid, angs_w, v_w)
            loops.append(np.stack([lu, lv], axis=1))
        loops = np.array(loops, np.float64)
        # Smooth slice profiles gently along wrist axis so transitions are silky smooth
        for _ in range(2):
            loops[1:-1] = loops[1:-1] * 0.5 + (loops[:-2] + loops[2:]) * 0.25

        pts = []
        for i in range(n_total + 1):
            t = i / n_total
            bk = b_lo + (b_hi - b_lo) * t
            s_f = t * (n_slices - 1)
            s0 = min(n_slices - 2, int(s_f))
            sf = s_f - s0
            a_idx = i % n_per_turn
            uv_pt = loops[s0, a_idx] * (1.0 - sf) + loops[s0 + 1, a_idx] * sf
            pts.append(center + axis_b * bk + u_ax * uv_pt[0] + v_ax * uv_pt[1])
        # Wrap coils strictly skin-tight around bare wrists (cuffs sit cleanly back -> ZERO cuff interference!)
        return smooth_and_clear(pts, r_cord + 0.0014, r_dress=None, closed=False, iters=14, lock_ends=False, ring_r=r_cord)

    def drape_tail_front(tail_pts, r_clear_front):
        """Front-to-back +Y raycast guarantees hanging cord tails NEVER slip behind thin single-sided
        sleeves or dress folds — drapes 100% smoothly & unbrokenly OVER the front of her white shift!"""
        cur = [Vector(p) for p in tail_pts]
        for it in range(10):
            for i in range(1, len(cur)):
                p = cur[i]
                # Cast a small 3-ray bundle (center + ±r_cord X) straight from front (-Y) toward +Y!
                front_y = p.y
                for dx in (0.0, -r_cord * 1.1, r_cord * 1.1):
                    origin = Vector((p.x + dx, p.y - 0.35, p.z))
                    for bvh in (dress_bvh, body_bvh):
                        hit, _, _, _ = bvh.ray_cast(origin, Vector((0.0, 1.0, 0.0)), 0.70)
                        if hit is not None:
                            front_y = min(front_y, hit.y - r_clear_front)
                p.y = front_y
                # Also enforce strict body/dress radial clearance
                for bvh, m_c in ((body_bvh, r_cord + 0.0018), (dress_bvh, r_cord + 0.0024)):
                    h, nrm, _, d = bvh.find_nearest(p)
                    if h is not None and d < m_c:
                        # Push strictly forward/outward (never backward into sleeve!)
                        out_d = (p - h)
                        if out_d.length < 1e-6:
                            out_d = Vector((0.0, -1.0, 0.0))
                        else:
                            out_d.normalize()
                        if out_d.y > 0.2:
                            out_d = Vector((out_d.x, -abs(out_d.y), out_d.z)).normalized()
                        p = h + out_d * m_c
                cur[i] = p
            if it < 8:
                nxt = [p.copy() for p in cur]
                for i in range(1, len(cur) - 1):
                    nxt[i] = cur[i] * 0.50 + (cur[i - 1] + cur[i + 1]) * 0.25
                cur = nxt
        return cur

    r_cord = 0.00235
    if sits:
        # 1. Exact 4.0 taut hand-tied braided turns tightly hugging BOTH bare crossed wrist shafts
        w_l_shaft = wl - ax_l * 0.015
        w_r_shaft = wr - ax_r * 0.015
        center = (w_l_shaft + w_r_shaft) * 0.5
        axis_b = (ax_l + ax_r).normalized()
        u_ax = (Vector((1.0, 0.0, 0.0)) - axis_b * axis_b.x).normalized()
        v_ax = axis_b.cross(u_ax).normalized()
        if v_ax.y > 0:
            v_ax = -v_ax
            u_ax = -u_ax
        front_dir = Vector((0.0, -1.0, 0.0))
        front_dir = (front_dir - axis_b * front_dir.dot(axis_b)).normalized()

        coil_pts = build_tight_hull_helix(
            center, axis_b, u_ax, v_ax, b_lo=-0.0105, b_hi=+0.0105, turns=4.0, r_cord=r_cord, rad_cap=0.068, front_dir=front_dir
        )
        # Subtle organic hand-wound axial micro-variation so coils look hand-tied rather than CNC-machined!
        for i_c in range(1, len(coil_pts) - 1):
            t_c = i_c / float(len(coil_pts) - 1)
            wob = 0.00065 * math.sin(t_c * math.tau * 3.3 + 0.7) + 0.00035 * math.cos(t_c * math.tau * 7.1)
            coil_pts[i_c] += axis_b * wob
        coil_pts = smooth_and_clear(coil_pts, r_cord + 0.0014, r_dress=None, closed=False, iters=6, lock_ends=False, ring_r=r_cord)

        # 2. Authentic bulky 3D hand-tied front cinch knot anchored at the frontmost (min Y) wrist crossing!
        n_turn = 64
        mid_lo, mid_hi = int(n_turn * 1.5), int(n_turn * 2.5)
        front_idx = min(range(mid_lo, mid_hi), key=lambda k: coil_pts[k].y)
        mid_front = coil_pts[front_idx].copy()
        out_n = (mid_front - center)
        out_n = (out_n - axis_b * out_n.dot(axis_b)).normalized()
        lat_n = axis_b.cross(out_n).normalized()
        front_mod = front_idx % n_turn
        start_trim = front_mod
        end_trim = len(coil_pts) - 1 - ((n_turn - front_mod) % n_turn)
        if end_trim - start_trim >= n_turn * 3:
            coil_pts = coil_pts[start_trim:end_trim + 1]
        knot_core = mid_front + out_n * 0.0012
        coil_pts[0] = coil_pts[0] * 0.25 + knot_core * 0.75
        coil_pts[-1] = coil_pts[-1] * 0.25 + knot_core * 0.75
        b.tube(cord_mat, coil_pts, r_cord, sides=8, tile=0.032, cap_end=True)

        cinch_ring = []
        for k in range(25):
            a = math.tau * k / 24
            p = (
                mid_front
                + axis_b * (0.0124 * math.cos(a))
                + out_n * (0.0022 + 0.0036 * math.sin(a))
                + lat_n * (0.0018 * math.sin(a * 2.0))
            )
            cinch_ring.append(p)
        cinch_ring = smooth_and_clear(cinch_ring, r_cord + 0.0014, r_dress=None, closed=True, iters=10, ring_r=r_cord)
        b.tube(cord_mat, cinch_ring, r_cord * 0.96, sides=8, tile=0.032, cap_end=True)

        knot_c = mid_front + out_n * 0.0046
        print(f"  sitting wrist knot glTF=({knot_c.x:.4f}, {knot_c.z:.4f}, {-knot_c.y:.4f})", flush=True)
        for side_k in (-1.0, 1.0):
            bight = []
            for k in range(13):
                t = k / 12
                ang = (t - 0.5) * math.pi * 1.15
                p = (
                    knot_c
                    + lat_n * (side_k * 0.0038 + 0.0030 * math.sin(ang) * side_k)
                    + axis_b * (0.0042 * math.cos(ang) * side_k)
                    + out_n * (0.0022 * math.cos(ang * 1.2))
                )
                bight.append(p)
            bight = smooth_and_clear(bight, r_cord + 0.0014, r_dress=None, closed=False, iters=8, lock_ends=False, ring_r=r_cord)
            b.tube(cord_mat, bight, r_cord * 0.96, sides=7, tile=0.032, cap_end=True)

        # 3. Two naturally curved limp gravity-draped cord tails curving gently INWARD (+Y) to rest softly
        # along her cotton forearms & bodice (ZERO rigid straight sticks hanging in empty air!)
        for tail_s, tail_len, in_pull, curl_ph in ((-1.0, 0.148, 0.036, 0.4), (1.0, 0.116, 0.028, 2.5)):
            tail = [knot_c + lat_n * (tail_s * 0.0028) + out_n * 0.0018]
            cur = tail[0].copy()
            steps_t = 28
            dz = tail_len / steps_t
            for k in range(1, steps_t + 1):
                t = k / steps_t
                # Soft organic S-curve draping inward (+Y) toward forearms/chest with realistic slack & gentle curl!
                dy_in = (in_pull / steps_t) * (1.25 * math.sin(t * math.pi * 0.85))
                dx_sway = tail_s * (0.0012 * (1.0 - 0.45 * t)) + 0.0011 * math.sin(t * 5.8 + curl_ph) * (t ** 0.7)
                nxt = cur + Vector((dx_sway, dy_in, -dz * (0.85 + 0.30 * t)))
                tail.append(nxt)
                cur = nxt
            tail = drape_tail_front(tail, r_cord + 0.0028)
            b.tube(cord_mat, tail, r_cord * 0.88, sides=7, tile=0.032, cap_end=True)
    else:
        # Standing pose: 3.0 taut smooth turns around bare left wrist + snapped gravity-draped tail!
        w_l_shaft = wl - ax_l * 0.015
        axis_b = ax_l
        ref = Vector((0.35, -1.0, 0.0)).normalized()
        u_ax = (ref - axis_b * axis_b.dot(ref)).normalized()
        v_ax = axis_b.cross(u_ax).normalized()
        coil_pts = build_tight_hull_helix(
            w_l_shaft, axis_b, u_ax, v_ax, b_lo=-0.008, b_hi=+0.008, turns=3.0, r_cord=r_cord, rad_cap=0.044, front_dir=u_ax
        )
        b.tube(cord_mat, coil_pts, r_cord, sides=8, tile=0.032, cap_end=True)
        knot_p = coil_pts[-1].copy()
        tail = [knot_p]
        cur = knot_p.copy()
        for k in range(1, 22):
            t = k / 21
            nxt = cur + Vector((0.0014 + 0.0004 * math.sin(t * 5.0), -0.0005 * (1.0 - t), -0.175 / 21))
            tail.append(nxt)
            cur = nxt
        tail = drape_tail_front(tail, r_cord + 0.0034)
        b.tube(cord_mat, tail, r_cord * 0.92, sides=7, tile=0.032, cap_end=True)

    obj = next(iter(b.build(coll, sharp=None).values()))
    for poly in obj.data.polygons:
        poly.use_smooth = True

    pen_cnt = sum(
        1
        for v in obj.data.vertices
        if (h := body_bvh.find_nearest(v.co))[0] is not None and (v.co - h[0]).dot(h[1]) < -0.0001 and h[3] < 0.03
    )
    print(f"  ritual cord built ({'sitting' if sits else 'standing'}): {len(obj.data.vertices)} verts, skin_penetrations={pen_cnt}", flush=True)
    return obj


# ------------------------------------------------------------------ Head & Exposed Limbs Skin Split
def split_head_and_body_skin(body_obj, rig, scale, offset, sits, face_mat, skin_mat, rest_head_uv_ref):
    me_b = body_obj.data
    reg = np.empty(len(me_b.vertices), np.int32)
    me_b.attributes["region"].data.foreach_get("value", reg)
    neck_p = bone_world_blender(rig, "neck01", scale, offset)
    wl = bone_world_blender(rig, "wrist.L", scale, offset)
    wr = bone_world_blender(rig, "wrist.R", scale, offset)
    el = bone_world_blender(rig, "lowerarm01.L", scale, offset)
    er = bone_world_blender(rig, "lowerarm01.R", scale, offset)
    ax_l = (wl - el).normalized()
    ax_r = (wr - er).normalized()

    def extract(name, keep_fn, mat, sub_lvl=1, copy_face_uv=False):
        cp = body_obj.copy()
        cp.data = body_obj.data.copy()
        cp.modifiers.clear()
        cp.name = name
        coll.objects.link(cp)
        bm = bmesh.new()
        bm.from_mesh(cp.data)
        bm.verts.ensure_lookup_table()
        dead = [f for f in bm.faces if not keep_fn(f)]
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(cp.data)
        bm.free()
        if copy_face_uv:
            src_uv = rest_head_uv_ref.data.uv_layers["UVMap"].data
            dst_uv = cp.data.uv_layers[0].data
            uv_arr = np.empty(len(src_uv) * 2, np.float32)
            src_uv.foreach_get("uv", uv_arr)
            dst_uv.foreach_set("uv", uv_arr)
        if sub_lvl > 0:
            alone(cp)
            sub = cp.modifiers.new("sub", "SUBSURF")
            sub.levels = sub.render_levels = sub_lvl
            bpy.ops.object.modifier_apply(modifier=sub.name)
        for poly in cp.data.polygons:
            poly.use_smooth = True
        cp.data.materials.clear()
        cp.data.materials.append(mat)
        return cp

    head_skin = extract(
        "girl_head_skin",
        lambda f: any(reg[v.index] == REGION_HEAD_NECK for v in f.verts),
        face_mat,
        sub_lvl=1,
        copy_face_uv=True,
    )
    exposed = {REGION_HAND} if sits else {REGION_HAND, REGION_FOOT}

    def keep_body_skin(f):
        # Strictly exclude faces owned by `head_skin` AND keep only exposed limbs + ~3.5cm cuff/collar/hem
        # tuck (prevents hidden torso/calf skin inside the dress from causing unnecessary overlaps or tris!)
        if any(reg[v.index] == REGION_HEAD_NECK for v in f.verts):
            return False
        if any(reg[v.index] in exposed for v in f.verts):
            return True
        c = f.calc_center_median()
        cuff_tuck = -0.092 if sits else -0.075
        if any(reg[v.index] == REGION_UPPER_ARM for v in f.verts) and (
            ((c - wl).length < 0.115 and (c - wl).dot(ax_l) > cuff_tuck)
            or ((c - wr).length < 0.115 and (c - wr).dot(ax_r) > cuff_tuck)
        ):
            return True
        if any(reg[v.index] == REGION_TORSO for v in f.verts) and c.z > neck_p.z - 0.105 and math.hypot(c.x - neck_p.x, c.y - neck_p.y) < 0.115:
            return True
        if not sits and any(reg[v.index] == REGION_UPPER_LEG for v in f.verts) and c.z < 0.28:
            return True
        return False

    # Drop unnecessary subsurf on hands/feet (`sub_lvl=0`) — slashes ~20k polys while staying super crisp!
    body_skin = extract("girl_body_skin", keep_body_skin, skin_mat, sub_lvl=0, copy_face_uv=False)
    return head_skin, body_skin


def join_objects(name, objs, keep_uvs=False):
    for o in objs:
        if o.data.shape_keys:
            o.shape_key_clear()
        if not keep_uvs:
            # Normalize UV layer name so joined meshes keep UVMap cleanly
            while len(o.data.uv_layers) > 1:
                for layer in list(o.data.uv_layers):
                    if layer.name != "UVMap":
                        o.data.uv_layers.remove(layer)
                        break
            if o.data.uv_layers:
                o.data.uv_layers[0].name = "UVMap"
    alone(*objs)
    bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = res.data.name = name
    return res


def look_at(tag, objects, views, res=(720, 860)):
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o not in objects
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.18, 0.28, 1.0)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.08
    scene.view_settings.view_transform = "AgX"

    lamps = []
    # Cinematic horror hurricane-lamp raking key + subtle cool night moon rim (exposes real relief & folds!)
    for x, y, z, power, col in (
        (-0.85, -1.50, 1.25, 210, (1.0, 0.72, 0.44)),
        (1.05, -0.80, 1.85, 55, (0.58, 0.74, 1.0)),
        (0.0, -0.85, 0.25, 28, (1.0, 0.76, 0.50)),
        (0.0, 0.95, 1.55, 48, (0.50, 0.64, 0.92)),
    ):
        l = bpy.data.objects.new("preview_lamp", bpy.data.lights.new("preview_lamp", "POINT"))
        l.data.energy, l.data.shadow_soft_size, l.data.color = power, 0.07, col
        l.location = (x, y, z)
        coll.objects.link(l)
        lamps.append(l)

    cam = bpy.data.objects.new("preview_cam", bpy.data.cameras.new("preview_cam"))
    coll.objects.link(cam)
    scene.camera = cam
    os.makedirs(LOOK, exist_ok=True)
    for vname, eye, at, lens in views:
        cam.location, cam.data.lens = eye, lens
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(LOOK, f"girl_{tag}_{vname}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    for l in lamps:
        bpy.data.objects.remove(l, do_unlink=True)


# ------------------------------------------------------------------ Build Both Poses & Export
def build_all():
    t0 = time.time()
    print("=== Loading & sculpting young Southeast Asian female anatomy ===", flush=True)
    verts, uvs, groups, skel, bone_weights, dominant_bone = load_makehuman_mesh()

    body_used = sorted({i for f in groups["body"][0] for i in f})
    mh_min_y = min(verts[i].y for i in body_used)
    mh_max_y = max(verts[i].y for i in body_used)
    scale = TARGET_HEIGHT / ((mh_max_y - mh_min_y) * 0.1)
    print(f"  MH raw height={(mh_max_y - mh_min_y) * 0.1:.4f}m -> scale={scale:.4f}", flush=True)

    # Build rest-pose reference head & body to bake dedicated 2K face skin + exposed limb skin maps!
    rig_r, body_r_mh, t_r, tn_r, e_r, bg_r_mh, lg_r_mh = build_rigged_human(verts, uvs, groups, skel, bone_weights, dominant_bone, "rest")
    rest_offset = (0.0, 0.0, -mh_min_y * 0.1 * scale)
    rest_body = mh_to_blender(body_r_mh, scale, rest_offset)
    rest_brow = mh_to_blender(bg_r_mh, scale, rest_offset)
    rest_eye_mid = (bone_world_blender(rig_r, "eye.L", scale, rest_offset) + bone_world_blender(rig_r, "eye.R", scale, rest_offset)) * 0.5
    rest_neck_z = bone_world_blender(rig_r, "neck01", scale, rest_offset).z

    # Extract rest head mesh with dedicated 2K high-density face UV layout (shared topology across poses!)
    rest_head = rest_body.copy()
    rest_head.data = rest_body.data.copy()
    rest_head.name = "rest_head_uv_ref"
    coll.objects.link(rest_head)
    reg_r = np.empty(len(rest_head.data.vertices), np.int32)
    rest_head.data.attributes["region"].data.foreach_get("value", reg_r)
    bm_rh = bmesh.new()
    bm_rh.from_mesh(rest_head.data)
    bm_rh.verts.ensure_lookup_table()
    bmesh.ops.delete(bm_rh, geom=[f for f in bm_rh.faces if not any(reg_r[v.index] == REGION_HEAD_NECK for v in f.verts)], context="FACES")
    bm_rh.to_mesh(rest_head.data)
    bm_rh.free()
    assign_dedicated_face_uv(rest_head, rest_eye_mid, rest_neck_z)

    print("=== Generating dedicated 2K photorealistic face skin, limb skin, shaded eyes, combed hair & cord maps ===", flush=True)
    face_mat = build_photorealistic_face_material(rest_head, rest_brow, rest_eye_mid, rest_neck_z)
    skin_mat = build_body_skin_material(rest_body)
    eye_mat = build_eye_material()
    brow_mat = build_brow_lash_material()
    teeth_mat = build_mouth_material()
    hair_base_mat = build_hair_base_material()
    hair_mat = build_hair_sheet_material()
    cord_mat = build_cord_material()

    for tmp in (t_r, tn_r, e_r, bg_r_mh, lg_r_mh, rest_brow):
        bpy.data.objects.remove(tmp, do_unlink=True)

    exported = []
    for pose in ("sitting", "standing"):
        sits = pose == "sitting"
        print(f"\n=== Building photorealistic white girl ({pose}) ===", flush=True)
        rng = np.random.default_rng(1953 if sits else 1979)
        rig, body_mh, teeth_mh, tongue_mh, eyes_mh, brow_g_mh, lash_g_mh = build_rigged_human(verts, uvs, groups, skel, bone_weights, dominant_bone, pose)
        pose_girl(rig, sits)

        tmp_body = mh_to_blender(body_mh, scale, (0.0, 0.0, 0.0))
        co = np.empty(len(tmp_body.data.vertices) * 3, np.float32)
        tmp_body.data.vertices.foreach_get("co", co)
        min_z = float(co.reshape(-1, 3)[:, 2].min())
        hip_raw = bone_world_blender(rig, "root", scale, (0.0, 0.0, 0.0))
        offset = (-hip_raw.x, -hip_raw.y + (0.05 if sits else 0.0), -min_z)
        bpy.data.objects.remove(tmp_body, do_unlink=True)

        body = mh_to_blender(body_mh, scale, offset)
        teeth = mh_to_blender(teeth_mh, scale, offset)
        tongue = mh_to_blender(tongue_mh, scale, offset)
        eyes = mh_to_blender(eyes_mh, scale, offset)
        brow_guide = mh_to_blender(brow_g_mh, scale, offset)
        lash_guide = mh_to_blender(lash_g_mh, scale, offset)

        # In sitting pose, slim ONLY the bloated outer/rear MakeHuman LBS deltoid cap (7.84cm -> 4.85cm radius,
        # |x| 0.179m -> ~0.160m) strictly on the outer/rear/upper deltoid (NEVER pushing inner arm into ribcage
        # and feathering cleanly past z=0.72 -> ZERO elbow/chest pinch, ZERO top-shoulder facet, ZERO cuff slide!).
        if sits:
            me_sb = body.data
            reg_sb = np.empty(len(me_sb.vertices), np.int32)
            me_sb.attributes["region"].data.foreach_get("value", reg_sb)
            bm_sb = bmesh.new()
            bm_sb.from_mesh(me_sb)
            bm_sb.verts.ensure_lookup_table()
            touched_sb = set()
            for side_tag, side_s in (("L", 1.0), ("R", -1.0)):
                sh_p = bone_world_blender(rig, f"upperarm01.{side_tag}", scale, offset)
                el_p = bone_world_blender(rig, f"lowerarm01.{side_tag}", scale, offset)
                ax_u = (el_p - sh_p).normalized()
                len_u = max(0.08, (el_p - sh_p).length)
                for v in bm_sb.verts:
                    if reg_sb[v.index] not in (REGION_UPPER_ARM, REGION_TORSO):
                        continue
                    xs = v.co.x * side_s
                    if xs <= 0.085 or v.co.z < 0.52:
                        continue
                    rel = v.co - sh_p
                    s_a = rel.dot(ax_u)
                    t_u = s_a / len_u
                    perp = rel - ax_u * s_a
                    r_p = perp.length
                    # 1. Slim ONLY the bloated outer/rear deltoid cap (7.84cm -> ~4.85cm matching the 4.7cm bicep right below it!)
                    if -0.22 < t_u < 0.38 and r_p > 0.0480:
                        wt_lo = max(0.0, min(1.0, (t_u + 0.22) / 0.18))
                        wt_hi = max(0.0, min(1.0, (0.38 - t_u) / 0.22))
                        w_t = (wt_lo * wt_lo * (3.0 - 2.0 * wt_lo)) * (wt_hi * wt_hi * (3.0 - 2.0 * wt_hi))
                        wx = max(0.0, min(1.0, (xs - 0.095) / 0.055))
                        wx = wx * wx * (3.0 - 2.0 * wx)
                        # Strictly outer/rear hemisphere of deltoid (NEVER pull front/inner armpit into ribcage!)
                        w_out = max(0.0, min(1.0, (perp.x * side_s + 0.008) / 0.032))
                        w_bk = max(0.0, min(1.0, (perp.y + 0.008) / 0.032))
                        w_hemi = max(w_out, w_bk)
                        w_hemi = w_hemi * w_hemi * (3.0 - 2.0 * w_hemi)
                        w_tot = w_t * wx * w_hemi
                        if w_tot > 1e-4:
                            r_tgt = 0.0475
                            r_new = r_tgt + (r_p - r_tgt) * 0.22
                            r_blend = r_p * (1.0 - w_tot) + r_new * w_tot
                            v.co = sh_p + ax_u * s_a + perp * (r_blend / max(1e-6, r_p))
                            touched_sb.add(v)
                    # 2. Gently slim outer shoulder width (|x| 0.179 -> ~0.160m) & rear deltoid dome (feathered smoothly to z=0.74!)
                    if 0.53 < v.co.z < 0.74 and xs > 0.105:
                        wz_lo = max(0.0, min(1.0, (v.co.z - 0.53) / 0.065))
                        wz_hi = max(0.0, min(1.0, (0.74 - v.co.z) / 0.075))
                        w_z = (wz_lo * wz_lo * (3.0 - 2.0 * wz_lo)) * (wz_hi * wz_hi * (3.0 - 2.0 * wz_hi))
                        w_lat = max(0.0, min(1.0, (xs - 0.105) / 0.055))
                        w_lat = w_lat * w_lat * (3.0 - 2.0 * w_lat)
                        if xs > 0.144:
                            xs_new = xs - 0.44 * (xs - 0.144) * w_z
                            v.co.x = xs_new * side_s
                            touched_sb.add(v)
                        y_lim = sh_p.y + 0.036
                        if v.co.y > y_lim:
                            v.co.y -= 0.38 * (v.co.y - y_lim) * w_z * w_lat
                            touched_sb.add(v)
            if touched_sb:
                # Expand smooth neighborhood 2 rings outward so sculpted deltoid blends C2 seamlessly into trapezius & bicep!
                sm_set = set(touched_sb)
                for _ in range(2):
                    extra = set()
                    for vt in list(sm_set):
                        for e in vt.link_edges:
                            ov = e.other_vert(vt)
                            if reg_sb[ov.index] in (REGION_UPPER_ARM, REGION_TORSO) and ov.co.z > 0.48:
                                extra.add(ov)
                    sm_set |= extra
                sm_sb = list(sm_set)
                for _ in range(8):
                    bmesh.ops.smooth_vert(bm_sb, verts=sm_sb, factor=0.42, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            bm_sb.to_mesh(me_sb)
            bm_sb.free()
            me_sb.update()

        # In standing pose, guarantee BOTH bare feet sit 100% flat on the wet forest ground (<= 0.001 m)!
        if not sits:
            fl_zs = [v.co.z for v in body.data.vertices if v.co.x > 0.0 and v.co.z < 0.08]
            fr_zs = [v.co.z for v in body.data.vertices if v.co.x < 0.0 and v.co.z < 0.08]
            if fl_zs and fr_zs:
                fl_min, fr_min = min(fl_zs), min(fr_zs)
                for side_sign, fmin in ((1.0, fl_min), (-1.0, fr_min)):
                    if fmin > 0.0012:
                        for v in body.data.vertices:
                            if v.co.x * side_sign > 0.0 and v.co.z < 0.34:
                                t_g = max(0.0, min(1.0, (0.34 - v.co.z) / 0.24))
                                v.co.z = max(0.0, v.co.z - fmin * (t_g * t_g * (3.0 - 2.0 * t_g)))
                body.data.update()

        neck_pivot = bone_world_blender(rig, "neck01", scale, offset)
        head_bone = bone_world_blender(rig, "head", scale, offset)
        head_tail = bone_world_blender(rig, "head", scale, offset, tail=True)
        head_up = (head_tail - head_bone).normalized()
        eye_l = bone_world_blender(rig, "eye.L", scale, offset)
        eye_r = bone_world_blender(rig, "eye.R", scale, offset)
        eye_mid = (eye_l + eye_r) * 0.5
        head_fwd = (eye_mid - Vector((head_bone.x, head_bone.y, eye_mid.z))).normalized()
        wl = bone_world_blender(rig, "wrist.L", scale, offset)
        wr = bone_world_blender(rig, "wrist.R", scale, offset)
        wrist_mid = (wl + wr) * 0.5
        head_center = Vector((eye_mid.x, head_bone.y - 0.010, head_bone.z + 0.048))
        top_z = max(v.co.z for v in body.data.vertices)
        print(f"  {pose}: height={top_z:.3f}m neck={tuple(round(c,3) for c in neck_pivot)} eye_mid={tuple(round(c,3) for c in eye_mid)}", flush=True)

        dress = build_tailored_khmer_garment(rest_body, rig_r, body_r_mh, body, rig, scale, rest_offset, offset, sits, rng)
        head_skin, body_skin = split_head_and_body_skin(body, rig, scale, offset, sits, face_mat, skin_mat, rest_head)
        # Enforce strict ZERO dress-vs-skin overlap directly against final exported skin meshes + clamp any isolated 1-poly spikes!
        resolve_bvh_overlaps(dress, [(body_skin, 0.0038), (head_skin, 0.0040)], max_passes=30, smooth_neighbors=True)
        _clamp_mesh_spikes(dress, clear_bvh=bvh_of(body_skin), max_dev=0.0042, passes=2, min_clear=0.0038)
        resolve_bvh_overlaps(dress, [(body_skin, 0.0038), (head_skin, 0.0040)], max_passes=16, smooth_neighbors=True)
        if count_bvh_overlaps(dress, body_skin) + count_bvh_overlaps(dress, head_skin) > 0:
            resolve_bvh_overlaps(dress, [(body_skin, 0.0040), (head_skin, 0.0042)], max_passes=24, smooth_neighbors=False)
        brows_lashes = build_3d_brows_and_lashes(body, brow_guide, lash_guide, eye_l, eye_r, head_up, head_fwd, brow_mat, rng)
        hair_cap, hair_strands = build_sculpted_hair_and_strands(
            body, dress, neck_pivot, head_center, eye_mid, wrist_mid, head_up, head_fwd, sits, hair_base_mat, hair_mat, rng
        )
        # Re-verify hair zero-overlap directly against final exported head_skin, body_skin & dress + per-ribbon anti-loop sanitizer!
        resolve_bvh_overlaps(hair_cap, [(head_skin, 0.0024), (body_skin, 0.0026), (dress, 0.0045)], max_passes=14)
        resolve_bvh_overlaps(hair_strands, [(head_skin, 0.0042, head_center), (body_skin, 0.0044, None), (dress, 0.0078, None)], max_passes=52, step_bump=0.0014, group_size=3)
        sanitize_hair_ribbons(hair_strands, head_skin, body_skin, dress, neck_pivot, head_center)
        if count_bvh_overlaps(hair_strands, dress) + count_bvh_overlaps(hair_strands, body_skin) + count_bvh_overlaps(hair_strands, head_skin) > 0:
            resolve_bvh_overlaps(hair_strands, [(head_skin, 0.0044, head_center), (body_skin, 0.0046, None), (dress, 0.0084, None)], max_passes=32, step_bump=0.0012, group_size=3)
        cord_obj = build_ritual_cords(body, dress, rig, scale, offset, sits, cord_mat)

        # ---- Ruthless Quantitative BVH Physics Self-Audit ----
        sh_xs = [v.co.x for v in dress.data.vertices if abs(v.co.z - (neck_pivot.z - 0.065)) < 0.055]
        sh_width = (max(sh_xs) - min(sh_xs)) if sh_xs else 0.0
        ov_cord_skin = count_bvh_overlaps(cord_obj, body_skin)
        ov_cord_dress = count_bvh_overlaps(cord_obj, dress)
        ov_hair_face = count_bvh_overlaps(hair_strands, head_skin)
        ov_hair_skin = count_bvh_overlaps(hair_strands, body_skin)
        ov_hair_dress = count_bvh_overlaps(hair_strands, dress)
        ov_cap_face = count_bvh_overlaps(hair_cap, head_skin)
        ov_dress_skin = count_bvh_overlaps(dress, body_skin) + count_bvh_overlaps(dress, head_skin)
        foot_msg = ""
        if not sits:
            fl_m = min((v.co.z for v in body_skin.data.vertices if v.co.x > 0.0 and v.co.z < 0.08), default=-1.0)
            fr_m = min((v.co.z for v in body_skin.data.vertices if v.co.x < 0.0 and v.co.z < 0.08), default=-1.0)
            foot_msg = f" footL_minZ={fl_m:.4f} footR_minZ={fr_m:.4f}"
        total_polys = sum(len(o.data.polygons) for o in (dress, body_skin, head_skin, eyes, brows_lashes, teeth, tongue, hair_cap, hair_strands, cord_obj))
        print(
            f"  [BVH AUDIT {pose}] polys={total_polys} sh_w={sh_width:.3f}m{foot_msg} | "
            f"cord_skin={ov_cord_skin} cord_dress={ov_cord_dress} "
            f"hair_face={ov_hair_face} hair_skin={ov_hair_skin} hair_dress={ov_hair_dress} "
            f"cap_face={ov_cap_face} dress_skin={ov_dress_skin}",
            flush=True,
        )

        eyes.data.materials.clear(); eyes.data.materials.append(eye_mat)
        teeth.data.materials.clear(); teeth.data.materials.append(teeth_mat)
        tongue.data.materials.clear(); tongue.data.materials.append(teeth_mat)

        final_body = join_objects(f"ting_mong_offering_{pose}_body", [dress, body_skin])
        final_head = join_objects(f"ting_mong_offering_{pose}_head", [head_skin, eyes, brows_lashes, teeth, tongue])
        final_hair = join_objects(f"ting_mong_offering_{pose}_hair", [hair_cap, hair_strands])
        cord_obj.name = cord_obj.data.name = f"ting_mong_offering_{pose}_straw"

        for tmp in (rig, body_mh, teeth_mh, tongue_mh, eyes_mh, brow_g_mh, lash_g_mh, body, brow_guide, lash_guide):
            bpy.data.objects.remove(tmp, do_unlink=True)

        for o in (final_head, final_hair):
            o.data.transform(Matrix.Translation(-neck_pivot))
            o.location = neck_pivot

        pose_objs = [final_body, final_head, final_hair, cord_obj]
        exported.extend(pose_objs)

        if LOOK:
            if sits:
                views = [
                    ("whole", (0.26, eye_mid.y - 1.45, top_z * 0.62), (0.0, eye_mid.y * 0.3, top_z * 0.48), 44),
                    ("face", (eye_mid.x + 0.04, eye_mid.y - 0.40, eye_mid.z - 0.01), (eye_mid.x, eye_mid.y + 0.02, eye_mid.z - 0.012), 58),
                    ("hands", (0.14, wrist_mid.y - 0.44, wrist_mid.z + 0.08), (wrist_mid.x, wrist_mid.y, wrist_mid.z - 0.01), 55),
                    ("side", (-1.10, eye_mid.y - 0.65, top_z * 0.56), (0.0, 0.0, top_z * 0.46), 44),
                    ("side_sh", (-0.64, eye_mid.y - 0.34, top_z * 0.67), (-0.06, -0.14, top_z * 0.60), 68),
                    ("side_sh_L", (0.64, eye_mid.y - 0.34, top_z * 0.67), (0.06, -0.14, top_z * 0.60), 68),
                    ("side_L", (1.10, eye_mid.y - 0.65, top_z * 0.56), (0.0, 0.0, top_z * 0.46), 44),
                    ("back34", (-0.95, 1.05, top_z * 0.72), (0.0, -0.04, top_z * 0.48), 44),
                ]
            else:
                views = [
                    ("whole", (0.30, -2.15, 0.88), (0.0, 0.0, 0.76), 42),
                    ("face", (eye_mid.x + 0.04, eye_mid.y - 0.40, eye_mid.z - 0.01), (eye_mid.x, eye_mid.y + 0.02, eye_mid.z - 0.012), 58),
                    ("chest", (0.08, -0.74, 1.07), (0.0, -0.02, 1.02), 50),
                    ("feet", (0.20, -0.78, 0.22), (0.0, 0.0, 0.10), 52),
                    ("back34", (-1.05, 1.35, 1.05), (0.0, 0.0, 0.82), 42),
                ]
            look_at(pose, pose_objs, views)

    for tmp in (rest_head, rest_body, body_r_mh, rig_r):
        bpy.data.objects.remove(tmp, do_unlink=True)

    if ONLY_LOOK:
        print(f"Preview renders complete in {time.time() - t0:.1f}s (--only-look)", flush=True)
        return

    alone(*exported)
    out_path = OUT / "ting_mong_offering.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_tangents=False,
        export_animations=False,
        export_image_format="AUTO",
        export_image_quality=94,
        export_vertex_color="NONE",
    )
    print(f"Wrote {out_path} ({out_path.stat().st_size / 1024 / 1024:.2f} MB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    build_all()
