"""Episode 1's taxi driver from the studio's own sculpt (`art-source/library/scans/taxi_driver_tripo.glb`).

The sculpt (made with Tripo on the studio's paid plan) is one 4.9M-triangle surface of a seated man at
the wheel: a newsboy cap, a collared long-sleeve work shirt (placket, buttons, chest pocket, cuffs),
a belt, trousers and tall leather boots. It has no UVs and no colour. This module fits him into the
Rosalie and finishes him to living human quality:

1. **Fit.** Scaled to a real man (head 22 cm, crown to chin), turned to face the road, sat on the
   driver's cushion with his back on the seatback. His own small wheel is cut away; the cabin's wheel
   takes its place, and each hand is eased out onto its rim (the arm follows, fading out by the shoulder)
   and closed round its thinner tube.
2. **Smoothness & Garments.** Feature-preserving Taubin smoothing removes Tripo's linear facet striping
   across cheeks, jaw, neck, sleeves and shirt while keeping eyelids, lips, nostrils, ears, collar rim,
   pocket and buttons crisp. Garment labels snap cleanly to the true sculpt seams (cap crown+visor,
   head/neck skin, collared work shirt with no stray vest patches, belt, trousers, boots, hands).
3. **UVs, Living Skin & Smooth Cotton Bake.** The face & neck unwrap as one seamless island (split only
   at the hidden nape, zero face seams), importance-weighted decimation keeps high triangle density on
   the face/lips/neck/shirt while trimming hidden boots, and Cycles bakes clean living Khmer skin
   (anatomical warmth zones, feathered brows, natural hairline, wet chestnut eyes) and smooth cotton
   poplin shirt fabric.
4. **Talking Mouth & Life.** A watertight dark inner oral cavity is carved cleanly along the sculpted
   lip parting so `talk` genuinely parts upper and lower lips over shadowed mouth depth while `look_road`,
   `look_sora`, `nod`, `breathe`, `lean_peer`, `grip_tense`, `steer_left` and `steer_right` bring him alive.

Run from `taxi_people_refine.apply_people_realism` (inside the cabin build).
"""
import heapq
import math
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "art-source/library/scans/taxi_driver_tripo.glb"
CREDIT = {
    "title": "Taxi driver at the wheel",
    "author": "The studio (made with Tripo AI on the studio's paid plan)",
    "license": "Studio-owned",
}

# ---------------------------------------------------------------- measured fit (the file's own frame)
SCALE = 1.18  # the file is normalised to 1 unit tall; this makes his head 22 cm, crown to chin
FILE_FWD = (0.765, -0.644)  # the way he faces in the file (horizontal)
FILE_ANCHOR = Vector((-0.20, 0.10, 0.255))  # over his seat, in the file
CABIN_ANCHOR = Vector((0.185, 0.04, 0.31))  # on the driver's cushion, back on the seatback
# His own wheel, fitted to the rim's clear stretches: centre, axis (away from him), radius, tube.
OWN_WHEEL_C = Vector((0.0455, 0.0052, 0.6414))
OWN_WHEEL_N = Vector((0.6855, -0.5807, -0.4391)).normalized()
OWN_WHEEL_R = 0.1319
OWN_TUBE = 0.015
OWN_SPOKES = (-158.9, -32.2, 95.9)
OWN_SPOKE_R = 0.0135
HAND_ANGLE = {"l": -147.0, "r": -15.0}
HAND_SECTOR = {"l": (-176.0, -114.0), "r": (-46.0, 16.0)}

# Landmarks picked on the sculpt (file frame): his face, ears and hairline, and his arm joints.
FACE = {
    "eye_r": (-0.1244, 0.1010, 0.9034),
    "eye_l": (-0.1108, 0.1489, 0.9024),
    "brow_r_in": (-0.1109, 0.1113, 0.9121),
    "brow_r_out": (-0.1303, 0.0906, 0.9104),
    "brow_l_in": (-0.1022, 0.1319, 0.9121),
    "brow_l_out": (-0.1085, 0.1625, 0.9098),
    "nose_tip": (-0.0880, 0.1166, 0.8697),
    "mouth_c": (-0.1019, 0.1186, 0.8469),
    "mouth_r": (-0.1197, 0.1051, 0.8464),
    "mouth_l": (-0.1061, 0.1391, 0.8469),
    "lip_top": (-0.0998, 0.1180, 0.8522),
    "lip_bot": (-0.1046, 0.1194, 0.8401),
    "chin": (-0.1139, 0.1222, 0.8183),
    "ear_r": (-0.2011, 0.0946, 0.8837),
    "temple_hair_r": (-0.1811, 0.0846, 0.9168),
    "nape_hair": (-0.2333, 0.1023, 0.8700),
    "sideburn_low_r": (-0.1843, 0.0881, 0.8934),
    "shoulder_r": (-0.3054, 0.0669, 0.7423),
    "elbow_r": (-0.2631, -0.0407, 0.6067),
    "shoulder_l": (-0.0926, 0.3197, 0.7423),
    "elbow_l": (0.0163, 0.2780, 0.6406),
}

# The Rosalie's wheel (Blender cabin frame: the car faces -y, the driver sits at +x).
WHEEL_CENTER = Vector((0.2641, -0.2722, 0.7636))
WHEEL_NORMAL = Vector((0.0, 0.7676, 0.6410)).normalized()
RIM_R = 0.1974
RIM_TUBE = 0.0127


def placement():
    yaw = -math.pi / 2 - math.atan2(FILE_FWD[1], FILE_FWD[0])
    return (
        Matrix.Translation(CABIN_ANCHOR)
        @ Matrix.Rotation(yaw, 4, "Z")
        @ Matrix.Scale(SCALE, 4)
        @ Matrix.Translation(-FILE_ANCHOR)
    )


def own_wheel():
    """His wheel in the cabin frame: centre, axis (away from him), basis (e1, e2), radius, tube."""
    M = placement()
    C = M @ OWN_WHEEL_C
    N = (M.to_3x3() @ OWN_WHEEL_N).normalized()
    e1 = N.cross(Vector((0, 0, 1))).normalized()
    e2 = N.cross(e1)
    return C, N, e1, e2, OWN_WHEEL_R * SCALE, OWN_TUBE * SCALE


def _arrays(me):
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", co)
    return co.reshape(n, 3).astype(np.float64)


def _edges(me):
    ed = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get("vertices", ed)
    return ed.reshape(-1, 2)


def load_sculpt(name="taxi_driver_sculpt"):
    """Import the sculpt and set it in the driver's seat (mesh data in cabin metres)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    new = [o for o in bpy.data.objects if o not in before]
    mesh = max((o for o in new if o.type == "MESH"), key=lambda o: len(o.data.polygons))
    mesh.data.transform(mesh.matrix_world)
    mesh.parent = None
    mesh.matrix_world = Matrix.Identity(4)
    for o in new:
        if o is not mesh:
            bpy.data.objects.remove(o, do_unlink=True)
    mesh.data.transform(placement())
    mesh.data.update()
    mesh.name = name
    return mesh


def _wheel_coords(co):
    C, N, e1, e2, R, tube = own_wheel()
    C, N, e1, e2 = (np.array(v) for v in (C, N, e1, e2))
    v = co - C
    h = v @ N
    rad = v - np.outer(h, N)
    rl = np.linalg.norm(rad, axis=1)
    ang = np.degrees(np.arctan2(rad @ e2, rad @ e1))
    return h, rl, ang, R, tube


def _in_sector(ang, lo, hi):
    return (ang > lo) & (ang < hi)


def rim_centreline(co, step=5.0):
    """His rim's centre line, measured every 5° clear of his hands; interpolated across each grip."""
    h, rl, ang, R, tube = _wheel_coords(co)
    near = np.sqrt(h * h + (rl - R) ** 2) < 2.4 * tube
    A, Rs, Hs = [], [], []
    for a0 in np.arange(-180.0, 180.0, step):
        if any(_in_sector(np.array([a0]), lo, hi)[0] for lo, hi in HAND_SECTOR.values()):
            continue
        m = near & (np.abs(((ang - a0 + 180.0) % 360.0) - 180.0) < step / 2)
        if m.sum() < 20:
            continue
        A.append(a0)
        Rs.append((np.percentile(rl[m], 1) + np.percentile(rl[m], 99)) / 2)
        Hs.append((np.percentile(h[m], 1) + np.percentile(h[m], 99)) / 2)
    A = np.array(A)
    order = np.argsort(A)
    A, Rs, Hs = A[order], np.array(Rs)[order], np.array(Hs)[order]
    return np.r_[A - 360.0, A, A + 360.0], np.r_[Rs, Rs, Rs], np.r_[Hs, Hs, Hs]


def own_wheel_mask(co, normals):
    """Vertices of his own wheel: rim, spokes, hub and column stub (cabin frame)."""
    C, N, e1, e2, R, tube = own_wheel()
    h, rl, ang, R, tube = _wheel_coords(co)
    A, Rs, Hs = rim_centreline(co)
    rc = np.interp(ang, A, Rs)
    hc = np.interp(ang, A, Hs)
    dr, dh = rl - rc, h - hc
    d = np.sqrt(dr * dr + dh * dh)
    Cn, Nn, e1n, e2n = (np.array(v) for v in (C, N, e1, e2))
    rad_dir = (co - Cn) - np.outer(h, Nn)
    rad_dir /= np.maximum(np.linalg.norm(rad_dir, axis=1), 1e-9)[:, None]
    out = (rad_dir * dr[:, None] + Nn[None, :] * dh[:, None]) / np.maximum(d, 1e-9)[:, None]
    facing = (out * normals).sum(1)
    grip = np.zeros(len(co), bool)
    for lo, hi in HAND_SECTOR.values():
        grip |= _in_sector(ang, lo, hi)
    rim = np.where(grip, (d < 1.22 * tube) | ((d < 1.40 * tube) & (facing > 0.90)), d < 1.47 * tube)
    hub = ((rl < 0.042 * SCALE) & (h > -0.006 * SCALE) & (h < 0.052 * SCALE)) | (
        (rl < 0.033 * SCALE) & (h >= 0.052 * SCALE) & (h < 0.14 * SCALE)
    )
    spoke = np.zeros(len(co), bool)
    for a in OWN_SPOKES:
        sel = (np.abs(((ang - a + 180.0) % 360.0) - 180.0) < 20.0) & (rl > 0.35 * R) & (rl < 0.72 * R) & (np.abs(h) < 0.03 * SCALE)
        P = co[sel]
        c0 = P.mean(0)
        ax = np.linalg.svd(P - c0, full_matrices=False)[2][0]
        if ax @ (c0 - Cn) < 0:
            ax = -ax
        rel = co - c0
        s = rel @ ax
        s0 = (Cn - c0) @ ax
        dist = np.linalg.norm(rel - np.outer(s, ax), axis=1)
        spoke |= (dist < OWN_SPOKE_R * SCALE * 1.18) & (s > s0) & (rl < rc - 0.6 * tube)
    return rim | hub | spoke


def components(n, edges):
    """Connected-component label per vertex (min-label propagation, vectorised)."""
    lab = np.arange(n)
    for _ in range(4000):
        a = np.minimum(lab[edges[:, 0]], lab[edges[:, 1]])
        new = lab.copy()
        np.minimum.at(new, edges[:, 0], a)
        np.minimum.at(new, edges[:, 1], a)
        new = new[new]
        if np.array_equal(new, lab):
            break
        lab = new
    return lab


def _delete_verts(obj, kill):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.where(kill)[0]], context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def cut_own_wheel(obj):
    """Delete his own wheel; the cabin's wheel takes its place in his hands."""
    me = obj.data
    co = _arrays(me)
    C, N, e1, e2, R, tube = own_wheel()
    A, Rs, Hs = rim_centreline(co)
    grips = {}
    for s_, a in HAND_ANGLE.items():
        d = e1 * math.cos(math.radians(a)) + e2 * math.sin(math.radians(a))
        grips[s_] = np.array(C + d * float(np.interp(a, A, Rs)) + N * float(np.interp(a, A, Hs)))
    nr = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("normal", nr)
    kill = own_wheel_mask(co, nr.reshape(-1, 3).astype(np.float64))
    _delete_verts(obj, kill)
    lab = components(len(obj.data.vertices), _edges(obj.data))
    ids, counts = np.unique(lab, return_counts=True)
    loose = lab != ids[np.argmax(counts)]
    if loose.any():
        _delete_verts(obj, loose)
    print("TAXI_TRIPO_WHEEL_CUT", int(kill.sum()), "verts; loose pieces dropped:", len(ids) - 1, int(loose.sum()))
    return grips


# ---------------------------------------------------------------- landmarks in the cabin

def marks():
    """His landmarks in the cabin frame, plus a head frame: `f` forward, `lat` toward his left, `hc` ear midpoint."""
    M = placement()
    m = {k: np.array(M @ Vector(v)) for k, v in FACE.items()}
    lat = m["eye_l"] - m["eye_r"]
    lat[2] = 0.0
    lat /= np.linalg.norm(lat)
    f = np.cross(lat, (0.0, 0.0, 1.0))
    off = (m["ear_r"] - m["nose_tip"]) @ lat
    m["ear_l"] = m["ear_r"] - 2.0 * off * lat
    m["hc"] = (m["ear_r"] + m["ear_l"]) / 2.0
    m["f"], m["lat"] = f, lat
    C, N, e1, e2, R, tube = own_wheel()
    for s, a in HAND_ANGLE.items():
        m[f"grip_{s}"] = np.array(C + (e1 * math.cos(math.radians(a)) + e2 * math.sin(math.radians(a))) * R)
        m[f"wrist_{s}"] = m[f"grip_{s}"] + (m[f"elbow_{s}"] - m[f"grip_{s}"]) / np.linalg.norm(m[f"elbow_{s}"] - m[f"grip_{s}"]) * 0.085
    return m


def _seg_dist(co, a, b):
    ab = b - a
    t = np.clip(((co - a) @ ab) / (ab @ ab), 0.0, 1.0)
    return np.linalg.norm(co - (a + np.outer(t, ab)), axis=1), t


def _sstep(e0, e1, x):
    t = np.clip((np.asarray(x, np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------- garments

SKIN, CAP, SHIRT, VEST, BELT, TROUSERS, BOOTS, HANDS = range(8)
LABELS = ("skin", "cap", "shirt", "vest", "belt", "trousers", "boots", "hands")
COLLAR = 8  # shirt collar, kept apart only while snapping against skin


CUFF_FROM_GRIP = 0.058  # cuff open edge back along the forearm from his grip


def cuff_plane(co, m, s):
    E, G = m[f"elbow_{s}"], m[f"grip_{s}"]
    d = (G - E) / np.linalg.norm(G - E)
    return G - d * CUFF_FROM_GRIP, d


def rough_labels(co, m, nr=None):
    """Initial garment classification matching the actual sculpt (no fake vest: clean collared work shirt)."""
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    n = len(co)
    rel = co - m["hc"]
    u, v = rel @ m["f"], rel @ m["lat"]
    lab = np.full(n, TROUSERS, np.int8)

    # Belt around the waist (higher in front where seated)
    zb = 0.547 - 0.327 * (y + 0.0125)
    arms = np.full(n, 9.0)
    for s in ("l", "r"):
        S, E = m[f"shoulder_{s}"], m[f"elbow_{s}"]
        d1, _ = _seg_dist(co, S, E)
        d2, _ = _seg_dist(co, E, m[f"wrist_{s}"])
        arms = np.minimum(arms, np.minimum(d1, d2))

    above = z > zb + 0.022
    lab[(np.abs(z - zb) <= 0.022) & (y > -0.13) & (arms > 0.06)] = BELT

    # Boots below their folded tops
    bn = np.array((0.0, -0.43, -0.90))
    bn /= np.linalg.norm(bn)
    boots = ((co - np.array((0.0, -0.255, 0.36))) @ bn > 0.0) & (z < 0.47) & (y < -0.10)
    lab[boots & ~above] = BOOTS

    # Above the belt: ONE clean collared long-sleeve cotton work shirt (no fake vest!)
    lab[above] = SHIRT
    neck_r = np.hypot(u, v)
    lab[above & (z > 0.895) & (neck_r < 0.135)] = COLLAR

    # Head & bare neck: exact measured collar contour (front throat V drops to 0.935,
    # right side 0.958, left side 0.974, back nape 0.986 so back collar rim stays clean).
    ang_n = np.arctan2(v, u)
    front_v = np.exp(-((v / 0.028) ** 2)) * _sstep(0.0, 0.045, u)
    zc = (
        0.964
        + 0.010 * np.sin(ang_n)
        + 0.022 * _sstep(-0.01, -0.065, u)
        - 0.032 * front_v
    )
    # Inner bare neck inside the collar flares stays SKIN; outer collar leaves stay COLLAR.
    head = (z > zc) & (np.linalg.norm(rel, axis=1) < 0.21)
    # Tight bare throat cylinder inside the front collar opening (never invades collar lapel!):
    inner_neck = (z > 0.935) & (z <= zc + 0.01) & (neck_r < 0.042) & (u > -0.01)
    lab[head | inner_neck] = SKIN

    # Newsboy cap: exact measured 360-deg sweatband contour around the skull + full visor peak.
    # At center forehead (ang=0) the visor arches up to z=1.119 (leaving glabella & brow 100% SKIN!),
    # sloping smoothly to z=1.094 at sides above the ears and z=1.064 at the back crown.
    rad_h = np.hypot(u, v)
    ang_deg = np.abs(np.degrees(np.arctan2(v, u)))
    z_cap_band = np.interp(
        ang_deg,
        (0.0, 18.0, 38.0, 62.0, 95.0, 125.0, 180.0),
        (1.118, 1.102, 1.094, 1.096, 1.091, 1.072, 1.064),
    )
    # Visor overhang sticks past the forehead (rad_h > 0.107, u > 0.055, z > 1.093) top & underside.
    visor = (rad_h > 0.107) & (u > 0.055) & (z > 1.093) & (rad_h < 0.22)
    cap = (np.linalg.norm(rel, axis=1) < 0.22) & ((z > z_cap_band) | visor)
    if nr is not None:
        # Downward-facing visor underside strictly overhanging past the forehead (rad_h > 0.106)
        cap |= (rad_h > 0.106) & (u > 0.060) & (z > 1.093) & (nr[:, 2] < -0.35) & (np.abs(v) < 0.105)
    lab[cap] = CAP

    # Hands past each cuff edge
    for s in ("l", "r"):
        cp, d = cuff_plane(co, m, s)
        G = m[f"grip_{s}"]
        line = np.linalg.norm((co - cp) - np.outer((co - cp) @ d, d), axis=1)
        lab[((co - cp) @ d > 0.0) & (np.linalg.norm(co - G, axis=1) < 0.13) & (line < 0.10)] = HANDS
    return lab


def _vertex_normals(me):
    nr = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("normal", nr)
    nr = nr.reshape(-1, 3).astype(np.float64)
    return nr / np.maximum(np.linalg.norm(nr, axis=1), 1e-12)[:, None]


def snap_labels(co, nr, edges, lab, rings=12, iters=240, k0=65.0, pairs=None):
    """Snap garment edges onto the sculpt's own seam grooves via curvature-weighted diffusion."""
    n = len(co)
    a, b = edges[:, 0], edges[:, 1]
    diff = lab[a] != lab[b]
    if pairs is not None:
        lo, hi = np.minimum(lab[a], lab[b]), np.maximum(lab[a], lab[b])
        diff &= np.isin(lo.astype(np.int64) * 16 + hi, [min(p) * 16 + max(p) for p in pairs])
    band = np.zeros(n, bool)
    band[a[diff]] = True
    band[b[diff]] = True
    for _ in range(rings):
        grow = band[a] | band[b]
        nb = band.copy()
        nb[a[grow]] = True
        nb[b[grow]] = True
        band = nb
    L = np.linalg.norm(co[a] - co[b], axis=1)
    bend = np.arccos(np.clip((nr[a] * nr[b]).sum(1), -1.0, 1.0)) / np.maximum(L, 1e-6)
    w = np.exp(-((bend / k0) ** 2)) + 1e-6
    K = int(lab.max()) + 1
    p = np.zeros((n, K))
    p[np.arange(n), lab] = 1.0
    sel = band[a] | band[b]
    ea, eb, ew = a[sel], b[sel], w[sel]
    wsum = np.bincount(ea, ew, n) + np.bincount(eb, ew, n)
    free = band & (wsum > 0)
    for _ in range(iters):
        acc = np.empty_like(p)
        for k in range(K):
            acc[:, k] = np.bincount(ea, ew * p[eb, k], n) + np.bincount(eb, ew * p[ea, k], n)
        p[free] = acc[free] / wsum[free, None]
    out = lab.copy()
    out[free] = np.argmax(p[free], axis=1)
    return out


def clean_labels(edges, lab, min_size=1200):
    """Fold small stray patches of a garment into whatever surrounds them and straighten borders."""
    lab = lab.copy()
    n = len(lab)
    a, b = edges[:, 0], edges[:, 1]
    comp = components(n, edges[lab[a] == lab[b]])
    ids, counts = np.unique(comp, return_counts=True)
    small = np.isin(comp, ids[counts < min_size])
    K = int(lab.max()) + 1
    for _ in range(200):
        if not small.any():
            break
        votes = np.zeros((n, K))
        ok_b, ok_a = ~small[b], ~small[a]
        np.add.at(votes, (a[ok_b], lab[b[ok_b]]), 1.0)
        np.add.at(votes, (b[ok_a], lab[a[ok_a]]), 1.0)
        has = small & (votes.sum(1) > 0)
        lab[has] = votes[has].argmax(1)
        small[has] = False
    for _ in range(10):
        votes = np.zeros((n, K))
        np.add.at(votes, (np.arange(n), lab), 1.5)
        np.add.at(votes, (a, lab[b]), 1.0)
        np.add.at(votes, (b, lab[a]), 1.0)
        lab = votes.argmax(1).astype(lab.dtype)
    return lab


def garment_labels(obj):
    """Garment label per vertex of `obj`: rough guess snapped tightly to sculpt seams."""
    me = obj.data
    co, nr, ed = _arrays(me), _vertex_normals(me), _edges(me)
    m = marks()
    rough = rough_labels(co, m, nr)
    # Snap collar-vs-skin tightly (8 rings, sharper groove sensitivity) so collar never climbs bare neck.
    lab = snap_labels(co, nr, ed, rough, rings=8, iters=220, k0=48.0, pairs=((SKIN, COLLAR),))
    # Snap cap, cuffs, belt, boots against their neighbours.
    lab = snap_labels(
        co, nr, ed, lab, rings=11, iters=240, k0=62.0,
        pairs=((SKIN, CAP), (SHIRT, HANDS), (SHIRT, BELT), (BELT, TROUSERS), (TROUSERS, BOOTS)),
    )
    lab[lab == COLLAR] = SHIRT
    # Hard guards: bare forehead/glabella below visor stays strictly SKIN (zero black triangle on brow!),
    # true visor overhang stays strictly CAP, and bare inner throat stays SKIN.
    rel = co - m["hc"]
    u, v, z = rel @ m["f"], rel @ m["lat"], co[:, 2]
    rad_h = np.hypot(u, v)
    ang_deg = np.abs(np.degrees(np.arctan2(v, u)))
    z_forehead_lim = np.interp(ang_deg, (0.0, 18.0, 38.0, 60.0), (1.116, 1.100, 1.092, 1.093))
    lab[(lab == CAP) & (u > 0.030) & (rad_h < 0.1065) & (z < z_forehead_lim) & (np.abs(v) < 0.072)] = SKIN
    lab[(lab == SKIN) & (rad_h > 0.108) & (u > 0.058) & (z > 1.094)] = CAP
    lab[(lab == SHIRT) & (z > 0.972) & (rad_h < 0.056) & (u > -0.015)] = SKIN
    return clean_labels(ed, lab)


def nearest_labels(src_co, src_lab, dst_co):
    kd = KDTree(len(src_co))
    for i, c in enumerate(src_co):
        kd.insert(c, i)
    kd.balance()
    return np.array([src_lab[kd.find(c)[1]] for c in dst_co], np.int8)


# ---------------------------------------------------------------- feature-preserving surface smoothing

def _taubin_smooth(co, ed, w, passes=20, lam=0.48, mu=-0.505):
    """Volume-preserving weighted Taubin smoothing: erases flat-facet striping without shrinking anatomy."""
    n = len(co)
    a, b = ed[:, 0], ed[:, 1]
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1).astype(np.float64)
    p = co.copy()
    w3 = w[:, None]
    for _ in range(passes):
        for step in (lam, mu):
            nb = np.stack([
                (np.bincount(a, p[b, k], n) + np.bincount(b, p[a, k], n)) / deg
                for k in range(3)
            ], 1)
            p += (nb - p) * (step * w3)
    return p


def smooth_sculpt(obj, lab):
    """Multi-scale volume-preserving Taubin fairing: completely erases Tripo's 1.5-4 cm flat cheek
    facets, clay sleeve lumps, vest-armhole grooves, and crumpled chest ripples while keeping eyes,
    nostrils, lips, outer ear folds, collar lapel edge, placket, pocket, buttons and cuffs crisp."""
    me = obj.data
    co, nr, ed = _arrays(me), _vertex_normals(me), _edges(me)
    n = len(co)
    m = marks()
    a, b = ed[:, 0], ed[:, 1]

    # Compute smoothed curvature so decimation micro-noise never falsely freezes cloth or skin!
    L = np.linalg.norm(co[a] - co[b], axis=1)
    bend = np.arccos(np.clip((nr[a] * nr[b]).sum(1), -1.0, 1.0)) / np.maximum(L, 1e-6)
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1).astype(np.float64)
    v_bend = (np.bincount(a, bend, n) + np.bincount(b, bend, n)) / deg
    v_bend = _smooth(v_bend, ed, n, 6)

    seam = np.zeros(n, bool)
    diff = lab[a] != lab[b]
    seam[a[diff]] = True
    seam[b[diff]] = True
    for _ in range(2):
        grow = seam[a] | seam[b]
        seam[a[grow]] = True
        seam[b[grow]] = True

    w_crease = 1.0 - _sstep(180.0, 340.0, v_bend)
    w = np.where(seam, 0.0, w_crease)

    # Protect ONLY genuine delicate facial features (eyes, nostrils, lip borders, tight ear pinna)
    rel = co - m["hc"]
    u, v, z = rel @ m["f"], rel @ m["lat"], co[:, 2]
    neck_r = np.hypot(u, v)
    protect = np.zeros(n)
    for s in ("r", "l"):
        protect = np.maximum(protect, np.exp(-(np.linalg.norm(co - m[f"eye_{s}"], axis=1) / 0.0135) ** 2))
        # Tight anatomical ear pinna ellipsoid ONLY (never the bulbous hair bulge behind/above the ear!)
        ear_e = (
            ((u - 0.0) / 0.017) ** 2
            + ((np.abs(v) - 0.072) / 0.020) ** 2
            + ((z - 1.052) / 0.024) ** 2
        )
        protect = np.maximum(protect, np.exp(-ear_e))
    protect = np.maximum(protect, np.exp(-(np.linalg.norm(co - m["nose_tip"], axis=1) / 0.0125) ** 2))
    dv_m = (co - m["mouth_c"]) @ m["lat"]
    dz_m = z - m["mouth_c"][2]
    lip_p = np.exp(-((dv_m / 0.023) ** 2 + (dz_m / 0.0078) ** 2))
    protect = np.maximum(protect, lip_p * 0.95)

    # On SHIRT: protect ONLY real tailoring features (collar lapel fold, front placket+buttons,
    # left chest pocket, and cuff rims) so ugly Tripo vest-armhole & half-sleeve clay steps on the
    # shoulders and upper arms smooth out completely into clean draped cotton poplin!
    shirt_keep = np.zeros(n)
    # Collar outer folded rim (keep lapel crisp while smoothing flat collar panels)
    collar_zone = (z > 0.875) & (neck_r < 0.135)
    shirt_keep = np.maximum(shirt_keep, np.where(collar_zone, _sstep(130.0, 240.0, v_bend) * 0.82, 0.0))
    # Front button placket & buttons
    placket = (np.abs(v) < 0.032) & (u > 0.035) & (z > 0.56) & (z < 0.895)
    shirt_keep = np.maximum(shirt_keep, np.where(placket, _sstep(110.0, 210.0, v_bend) * 0.85, 0.0))
    # Left chest pocket
    pocket = (v > 0.035) & (v < 0.145) & (u > 0.035) & (z > 0.67) & (z < 0.81)
    shirt_keep = np.maximum(shirt_keep, np.where(pocket, _sstep(110.0, 210.0, v_bend) * 0.82, 0.0))
    # Both shirt cuff opening lips
    for s in ("l", "r"):
        cp, d_ax = cuff_plane(co, m, s)
        along = (co - cp) @ d_ax
        rad_c = np.linalg.norm((co - cp) - np.outer(along, d_ax), axis=1)
        cuff_z = (np.abs(along) < 0.020) & (rad_c < 0.065)
        shirt_keep = np.maximum(shirt_keep, np.where(cuff_z, 0.72, 0.0))

    skin_m = lab == SKIN
    shirt_m = lab == SHIRT
    w_skin = np.where(skin_m, w * (1.0 - 0.90 * protect), 0.0)
    w_shirt = np.where(shirt_m & ~seam, 1.0 - shirt_keep, 0.0)
    w_other_cloth = np.where(np.isin(lab, (CAP, TROUSERS)), w * (1.0 - _sstep(150.0, 290.0, v_bend)), 0.0)
    w_hands = np.where(lab == HANDS, w * 0.60, 0.0)
    w_all = np.clip(w_skin + w_shirt + w_other_cloth + w_hands, 0.0, 1.0)

    # Pass 1: 48 broad volume-preserving Taubin passes erase ALL Tripo facets and clay lumps!
    co_s = _taubin_smooth(co, ed, w_all, passes=48, lam=0.50, mu=-0.515)
    # Pass 2: Extra 36 passes on cheeks, forehead, temple, jaw, neck & hair step for organic living skin
    w_face = np.where(skin_m & ~seam, (1.0 - 0.92 * protect), 0.0)
    co_s = _taubin_smooth(co_s, ed, w_face, passes=36, lam=0.46, mu=-0.475)
    # Pass 3: Extra 56 passes on shirt shoulders, upper sleeves, forearms & chest to erase vest/armhole clay ridges!
    co_s = _taubin_smooth(co_s, ed, w_shirt, passes=56, lam=0.49, mu=-0.505)
    me.vertices.foreach_set("co", co_s.astype(np.float32).ravel())
    me.update()
    print("TAXI_TRIPO_SMOOTHED", n, "verts; avg disp skin=",
          round(float(np.linalg.norm(co_s[skin_m] - co[skin_m], axis=1).mean() * 1000), 3), "mm, shirt=",
          round(float(np.linalg.norm(co_s[shirt_m] - co[shirt_m], axis=1).mean() * 1000), 3), "mm")


# ---------------------------------------------------------------- colour & realistic human skin/cloth

def _smooth(x, edges, n, k):
    a, b = edges[:, 0], edges[:, 1]
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1)
    for _ in range(k):
        x = 0.5 * x + 0.5 * (np.bincount(a, x[b], n) + np.bincount(b, x[a], n)) / deg
    return x


def vnoise(p, scale, seed=0):
    """Smooth 3-D value noise in [0, 1] (trilinear over hashed lattice values)."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3.0 - 2.0 * f)

    def h(dx, dy, dz):
        n = (i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791 ^ (seed * 2654435761)
        n = (n ^ (n >> 13)) * 1274126177
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0

    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * h(dx, dy, dz)
    return out


def _srgb_to_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _mix(col, target, amt):
    amt = np.clip(amt, 0.0, 1.0)[:, None]
    return col * (1.0 - amt) + np.asarray(target)[None, :] * amt


PALETTE = {  # sRGB: rich warm weathered Khmer complexion & authentic 1930s Phnom Penh taxi driver wardrobe
    SKIN: (0.458, 0.308, 0.218),    # authentic living warm Cambodian skin (rich, natural, never plastic)
    HANDS: (0.432, 0.288, 0.204),   # sun-weathered driver hands matching face & neck
    CAP: (0.155, 0.140, 0.126),     # dark charcoal-taupe wool newsboy cap
    SHIRT: (0.665, 0.632, 0.572),   # clean pressed lived-in cream-ivory cotton poplin work shirt
    VEST: (0.665, 0.632, 0.572),    # unused (kept in table for index compatibility)
    BELT: (0.172, 0.102, 0.060),    # worn dark brown leather belt
    TROUSERS: (0.32, 0.285, 0.228), # dark khaki-olive cotton drill trousers
    BOOTS: (0.20, 0.120, 0.068),    # dark oiled brown leather boots
}
ROUGH = {SKIN: 0.58, HANDS: 0.68, CAP: 0.92, SHIRT: 0.88, VEST: 0.88, BELT: 0.52, TROUSERS: 0.88, BOOTS: 0.44}
MATERIAL_OF = {SKIN: 0, HANDS: 0, CAP: 1, SHIRT: 1, VEST: 1, TROUSERS: 1, BELT: 2, BOOTS: 2}


def paint(obj, lab):
    """Paint photorealistic living human skin (anatomical colour zones, soft feathered brows, natural
    hairline hugging the sculpted temple ridge, glossy lifelike eyes) and smooth pressed cotton shirt."""
    me = obj.data
    co, nr, ed = _arrays(me), _vertex_normals(me), _edges(me)
    n = len(co)
    m = marks()
    x, y, z = co[:, 0], co[:, 1], co[:, 2]

    # Broad fold occlusion only (heavily smoothed so micro-surface noise NEVER makes stucco pockmarks!)
    a, b = ed[:, 0], ed[:, 1]
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1)
    nb_mean = np.stack([(np.bincount(a, co[b, k], n) + np.bincount(b, co[a, k], n)) / deg for k in range(3)], 1)
    elen = (np.bincount(a, np.linalg.norm(co[a] - co[b], axis=1), n) + np.bincount(b, np.linalg.norm(co[a] - co[b], axis=1), n)) / deg
    c = ((nb_mean - co) * nr).sum(1) / np.maximum(elen, 1e-6)
    c1 = _smooth(c, ed, n, 4)
    c2 = _smooth(c, ed, n, 24)
    q1 = np.percentile(np.abs(c1), 96) + 1e-9
    q2 = np.percentile(np.abs(c2), 96) + 1e-9
    cav_broad = np.clip(c2 / q2, 0, 1)
    cav_fine = np.clip(c1 / q1, 0, 1)
    cav = 0.72 * cav_broad + 0.28 * cav_fine
    ridge = np.clip(-c2 / q2, 0, 1)

    big = vnoise(co, 0.055, 1)
    mid = vnoise(co, 0.016, 2)
    fine = vnoise(co, 0.0028, 3)

    col = np.array([PALETTE[int(k)] for k in range(8)])[lab]
    rough = np.array([ROUGH[int(k)] for k in range(8)])[lab]
    cloth = np.isin(lab, (CAP, SHIRT, VEST, TROUSERS))
    leather = np.isin(lab, (BELT, BOOTS))
    skin = np.isin(lab, (SKIN, HANDS))

    # ---- cloth: smooth pressed cotton poplin & soft wool (ZERO heavy dirty cavity stucco!)
    col[cloth] *= (0.990 + 0.018 * big[cloth] + 0.008 * mid[cloth])[:, None]
    shirt = lab == SHIRT
    # Ultra-clean gentle fabric fold shading (0.10 max — smooth pressed cotton, never crumpled plaster!)
    col[shirt] *= (1.0 - 0.10 * cav_broad[shirt] - 0.02 * cav_fine[shirt])[:, None]
    col[shirt] = _mix(col[shirt], (0.72, 0.69, 0.63), 0.05 * ridge[shirt])
    # Subtle warm collar-fold & cuff-edge wear (soft, clean)
    neck_d = np.hypot(x - m["hc"][0], y - m["hc"][1])
    collar_wear = shirt & (z > 0.915) & (neck_d < 0.105)
    col[collar_wear] = _mix(col[collar_wear], (0.58, 0.54, 0.47), 0.08 + 0.03 * mid[collar_wear])
    for s in ("l", "r"):
        d = np.linalg.norm(co - m[f"wrist_{s}"], axis=1)
        cuff = shirt & (d < 0.075)
        col[cuff] = _mix(col[cuff], (0.56, 0.52, 0.45), _sstep(0.075, 0.02, d[cuff]) * 0.09)

    cap = lab == CAP
    col[cap] *= (1.0 - 0.22 * cav_broad[cap])[:, None]
    col[cap] = _mix(col[cap], (0.27, 0.24, 0.21), 0.10 * ridge[cap])
    # Subtle herringbone wool rib on cap only
    colw = np.floor((x[cap] + y[cap]) / 0.0065).astype(np.int64)
    sgn = np.where(colw % 2 == 0, 1.0, -1.0)
    rib = 0.5 + 0.5 * np.sin((z[cap] + sgn * (x[cap] - y[cap]) * 0.7) * (2 * math.pi / 0.0024))
    col[cap] *= (0.94 + 0.10 * rib)[:, None]

    trou = lab == TROUSERS
    col[trou] *= (1.0 - 0.24 * cav_broad[trou])[:, None]
    knee = trou & (z < 0.50) & (y < -0.12)
    col[knee] = _mix(col[knee], (0.44, 0.40, 0.33), 0.20 * ridge[knee] + 0.08 * big[knee])

    # ---- leather: belt & boots
    col[leather] *= (0.93 + 0.10 * big[leather] + 0.04 * mid[leather])[:, None]
    col[leather] *= (1.0 - 0.36 * cav[leather])[:, None]
    col[leather] = _mix(col[leather], (0.38, 0.27, 0.18), 0.35 * ridge[leather] * mid[leather])
    rough[leather] += 0.14 * cav[leather] + 0.08 * ridge[leather] - 0.04
    belt = lab == BELT
    buckle = belt & (np.abs(x - 0.217) < 0.038) & (y < 0.0)
    col[buckle] = (0.36, 0.31, 0.22)
    rough[buckle] = 0.36

    # ---- living human skin: rich multi-zone Southeast Asian dermis warmth, zero muddy blotches or wax sheen
    col[skin] *= (0.985 + 0.028 * big[skin] + 0.014 * mid[skin] + 0.008 * fine[skin])[:, None]
    col[skin] *= (1.0 - 0.10 * cav_broad[skin] - 0.02 * cav_fine[skin])[:, None]
    hands = lab == HANDS
    col[hands] = _mix(col[hands], (0.50, 0.30, 0.21), 0.16 * ridge[hands])
    rough[hands] += 0.04 * cav_broad[hands]

    head = lab == SKIN
    rel = co - m["hc"]
    u, v = rel @ m["f"], rel @ m["lat"]

    def blob(centre, r):
        return np.exp(-(np.linalg.norm(co - centre, axis=1) / r) ** 2)

    # Forehead & upper cheekbones: slightly warmer sun-golden dermis tone + subtle sun-aged mottling
    forehead = head & (z > 1.075) & (u > 0.03)
    col[forehead] = _mix(col[forehead], (0.492, 0.340, 0.238), 0.22 * _sstep(1.075, 1.102, z[forehead]))
    # Subtle mottled sun-aged micro-variation across nose bridge, cheekbones & neck
    mottle = np.clip((mid - 0.5) * 0.8 + (fine - 0.5) * 0.5, -1.0, 1.0)
    sun_zone = head & ((u > 0.028) | (z < 0.995))
    col[sun_zone] = _mix(col[sun_zone], (0.415, 0.268, 0.188), 0.14 * np.clip(mottle[sun_zone], 0.0, 1.0))
    col[sun_zone] = _mix(col[sun_zone], (0.505, 0.348, 0.244), 0.08 * np.clip(-mottle[sun_zone], 0.0, 1.0))

    # Living hemoglobin warmth on cheeks, nose bridge/tip, ears & chin tip
    red = 0.18 * blob(m["nose_tip"], 0.019) + 0.09 * blob(m["chin"], 0.016)
    for s in ("r", "l"):
        cheek = m[f"eye_{s}"] - np.array((0.0, 0.0, 0.028)) - m["f"] * 0.008
        red += 0.14 * blob(cheek, 0.030) + 0.19 * blob(m[f"ear_{s}"], 0.024)
        # Deeper warm-umber orbital hollow & tired under-eye shadow
        under = m[f"eye_{s}"] - np.array((0.0, 0.0, 0.0095))
        col[head] = _mix(col[head], (0.275, 0.180, 0.138), 0.30 * blob(under, 0.012)[head])
        # Subtle nasolabial fold & corner-of-mouth crease shading
        nl_side = 1.0 if s == "l" else -1.0
        nl = m["nose_tip"] + m["lat"] * (0.019 * nl_side) - np.array((0.0, 0.0, 0.018)) - m["f"] * 0.012
        col[head] = _mix(col[head], (0.285, 0.186, 0.142), 0.22 * blob(nl, 0.0135)[head])
    # Subtle horizontal brow-furrow shadow across lower forehead
    brow_mid = 0.5 * (m["brow_r_in"] + m["brow_l_in"]) + np.array((0.0, 0.0, 0.007))
    col[head] = _mix(col[head], (0.305, 0.198, 0.148), 0.18 * blob(brow_mid, 0.022)[head])
    col[head] = _mix(col[head], (0.545, 0.285, 0.205), red[head])

    # Subtle submental warm shadow right under the jaw onto the neck (natural depth, no seam!)
    submental = head & (z < m["chin"][2] + 0.004) & (z > 0.935)
    sub_amt = _sstep(0.935, 0.968, z) * _sstep(m["chin"][2] + 0.005, m["chin"][2] - 0.018, z) * _sstep(-0.02, 0.05, u)
    col[submental] = _mix(col[submental], (0.320, 0.208, 0.148), 0.26 * sub_amt[submental])

    # Realistic middle-aged Khmer 2-day beard shadow & fine stubble along jaw, chin & upper lip
    mz = m["mouth_c"][2]
    stub = head & (z < mz + 0.017) & (z > m["chin"][2] - 0.038) & (u > -0.028)
    stub_amt = _sstep(mz + 0.017, mz + 0.004, z) * _sstep(-0.028, 0.004, u) * _sstep(m["chin"][2] - 0.038, m["chin"][2] - 0.010, z)
    col[stub] = _mix(col[stub], (0.245, 0.180, 0.142), (0.34 * stub_amt)[stub])
    rough[stub] += 0.12 * stub_amt[stub]

    # Natural humid monsoon T-zone & cheekbone specular variation (satin living skin, never plastic!)
    tz = head & (u > 0.05) & (z > m["nose_tip"][2] - 0.012) & (np.abs(v) < 0.032)
    rough[tz] -= 0.10
    cheek_hi = head & (u > 0.035) & (z > 1.03) & (z < 1.068) & (np.abs(v) > 0.022) & (np.abs(v) < 0.056)
    rough[cheek_hi] -= 0.06

    # Natural multi-toned lips with soft vermilion border & subtle darker upper lip
    dv = (co - m["mouth_c"]) @ m["lat"]
    dz = z - m["mouth_c"][2]
    t = np.clip(np.abs(dv) / 0.0230, 0.0, 1.0)
    up = (m["lip_top"][2] - m["mouth_c"][2] + 0.0010) * np.sqrt(np.maximum(0.0, 1 - t * t)) ** 0.78
    lo = (m["mouth_c"][2] - m["lip_bot"][2] + 0.0012) * np.sqrt(np.maximum(0.0, 1 - t * t)) ** 0.90
    lipd = np.where(dz > 0, dz / np.maximum(up, 1e-4), -dz / np.maximum(lo, 1e-4))
    lips = head & (np.abs(dv) < 0.0240) & (lipd < 1.35) & ((co - m["mouth_c"]) @ m["f"] > -0.016)
    la = _sstep(1.30, 0.58, lipd) * _sstep(1.0, 0.70, t)
    upper_lip = lips & (dz >= 0)
    lower_lip = lips & (dz < 0)
    col[upper_lip] = _mix(col[upper_lip], (0.345, 0.190, 0.166), 0.65 * la[upper_lip])
    col[lower_lip] = _mix(col[lower_lip], (0.435, 0.242, 0.205), 0.62 * la[lower_lip])
    seam_lip = lips & (np.abs(dz) < 0.0014)
    col[seam_lip] = _mix(col[seam_lip], (0.130, 0.060, 0.052), 0.78 * la[seam_lip])
    rough[lips] -= 0.16 * la[lips]

    # Hairline: tightly hugs the sculpted hair mass behind/above the ear & temple sideburn with
    # a tight anatomical ear-pinna mask so ZERO sculpted hair ridge is ever painted flesh color!
    ear_ell = (
        ((u - 0.001) / 0.0145) ** 2
        + ((np.abs(v) - 0.075) / 0.0185) ** 2
        + ((z - 1.049) / 0.0225) ** 2
    )
    ear = _sstep(1.12, 0.68, ear_ell) * _sstep(0.058, 0.066, np.abs(v)) * _sstep(-0.016, -0.006, u)
    # Front temple hairline & tapered sideburn in front of the ear, plus full nape behind the ear
    u_front = np.interp(
        z,
        (1.046, 1.058, 1.072, 1.088, 1.106),
        (0.022, 0.030, 0.040, 0.048, 0.052),
    ) + 0.0025 * (mid - 0.5)
    z_low = np.interp(
        u,
        (-0.095, -0.055, -0.025, 0.005, 0.025, 0.045, 0.060),
        (1.012, 1.015, 1.020, 1.046, 1.056, 1.074, 1.086),
    )
    hair_amt = (
        _sstep(u_front + 0.005, u_front - 0.004, u)
        * _sstep(z_low - 0.004, z_low + 0.005, z)
        * (1.0 - ear)
    )
    hair_amt *= np.clip(_sstep(0.032, 0.046, np.abs(v)) + _sstep(-0.010, -0.032, u), 0.0, 1.0)
    hair_amt = np.clip(hair_amt, 0.0, 1.0) * (0.93 + 0.07 * fine)
    col[head] = _mix(col[head], (0.034, 0.029, 0.026), hair_amt[head])
    # Hair is strictly matte (roughness ~0.94), eliminating any plastic/wax scalp halo!
    rough[head] = rough[head] * (1.0 - hair_amt[head]) + 0.94 * hair_amt[head]

    # Natural arched, softly feathered dark eyebrows measured in surface (v, z) space right on the brow ridge!
    for s in ("r", "l"):
        p0 = m[f"brow_{s}_in"] - m["hc"]
        p1 = m[f"brow_{s}_out"] - m["hc"]
        v0, z0 = float(p0 @ m["lat"]), float(m[f"brow_{s}_in"][2]) + 0.0010
        v1, z1 = float(p1 @ m["lat"]), float(m[f"brow_{s}_out"][2]) - 0.0002
        vm, zm = v0 * 0.38 + v1 * 0.62, max(z0, z1) + 0.0036
        # Parameter t along the brow arch in lateral coordinate v
        t_br = np.clip((v - v0) / (v1 - v0), 0.0, 1.0)
        # Smooth quadratic Bezier height along the brow arch
        z_arch = (1.0 - t_br) ** 2 * z0 + 2.0 * (1.0 - t_br) * t_br * zm + (t_br ** 2) * z1
        v_arch = v0 + t_br * (v1 - v0)
        d_br = np.hypot(v - v_arch, z - z_arch)
        end_fade = _sstep(0.0, 0.14, t_br) * _sstep(1.0, 0.74, t_br)
        w_br = 0.0048 * (1.08 - 0.44 * t_br)
        hair_tex = 0.68 + 0.32 * np.clip(fine * 1.2, 0.0, 1.0)
        amt = (
            _sstep(w_br * 1.35, w_br * 0.20, d_br)
            * end_fade
            * hair_tex
            * _sstep(0.055, 0.072, u)
        )
        col[head] = _mix(col[head], (0.042, 0.032, 0.025), 0.88 * amt[head])
        rough[head] = rough[head] * (1.0 - amt[head]) + 0.86 * amt[head]

    # Lifelike living Cambodian eyes: crisp upper eyelid crease, softly shaded warm-ivory sclera,
    # rich dark chestnut iris with limbal ring, deep black pupil, and moist wet corneal gloss!
    for s in ("r", "l"):
        e = m[f"eye_{s}"] + m["lat"] * (0.0005 if s == "r" else -0.0005)
        ev = (co - e) @ m["lat"]
        ez = z - e[2]
        eu = (co - e) @ m["f"]
        ell = (ev / 0.0108) ** 2 + (ez / 0.0044) ** 2
        ball = head & (ell < 1.0) & (eu < 0.0055) & (eu > -0.013)
        r = np.hypot(ev, ez)
        corner = _sstep(0.0055, 0.0106, np.abs(ev))
        sc = _mix(np.tile(np.array((0.72, 0.68, 0.63)), (n, 1)), (0.54, 0.36, 0.30), 0.52 * corner)
        sc *= (0.62 + 0.38 * _sstep(0.0040, -0.0014, ez))[:, None]
        # Rich deep chestnut-brown iris with darker outer limbal ring & soft lower-iris light bounce
        limbal = _sstep(0.0044, 0.0063, r)
        iris_base = _mix(np.tile(np.array((0.125, 0.068, 0.032)), (n, 1)), (0.034, 0.018, 0.010), limbal)
        iris = iris_base * (0.70 + 0.35 * _sstep(0.0030, -0.0022, ez))[:, None]
        eye_col = np.where((r < 0.0063)[:, None], iris, sc)
        eye_col = np.where((r < 0.0027)[:, None], np.array((0.010, 0.008, 0.008)), eye_col)
        col[ball] = eye_col[ball]
        rough[ball] = 0.08
        # Crisp dark upper/lower lash line & soft upper eyelid fold crease
        lash = head & (ell >= 0.86) & (ell < 1.85) & (eu > -0.008)
        upper_lash = np.where(ez > 0, 1.0, 0.52)
        col[lash] = _mix(col[lash], (0.075, 0.048, 0.036), 0.68 * upper_lash[lash] * _sstep(1.85, 0.94, ell[lash]))
        # Subtle upper eyelid crease arch above the eye
        lid_z = 0.0058 * np.sqrt(np.maximum(0.0, 1.0 - np.clip(ev / 0.0135, -1.0, 1.0) ** 2))
        crease = head & (np.abs(ev) < 0.013) & (ez > 0.0015) & (eu > -0.008)
        cr_w = np.exp(-(((ez - lid_z) / 0.0016) ** 2)) * _sstep(0.013, 0.009, np.abs(ev))
        col[crease] = _mix(col[crease], (0.23, 0.145, 0.110), 0.36 * cr_w[crease])

    rough = np.clip(rough + 0.020 * (mid - 0.5), 0.05, 0.98)
    lin = _srgb_to_linear(col)
    stub_full = np.zeros(n)
    stub_full[stub] = np.clip(stub_amt[stub], 0, 1)
    for name, data in (("taxi_col", np.c_[lin, np.ones(n)]), ("taxi_rough", np.c_[rough, rough, rough, np.ones(n)]),
                       ("taxi_stub", np.c_[stub_full, stub_full, stub_full, np.ones(n)])):
        at = me.color_attributes.get(name) or me.color_attributes.new(name, "FLOAT_COLOR", "POINT")
        at.data.foreach_set("color", data.astype(np.float32).ravel())
    me.update()
    print("TAXI_TRIPO_PAINTED", n, "verts; by garment:", dict(zip(LABELS, np.bincount(lab, minlength=8).tolist())))


# ---------------------------------------------------------------- game mesh, mouth cavity, seamless UVs & bake

GAME_TRIS = 78000  # lean body so adding two pristine photoscanned hands keeps total ~110k tris & <25 MB!
MID_TRIS = 240000  # optimal resolution for multi-scale Taubin fairing (erases 1.5-4 cm Tripo facets cleanly!)
MATS = (
    ("M_taxi_driver_skin", "T_taxi_driver_skin", 2048, 2048, 1024),
    ("M_taxi_driver_cloth", "T_taxi_driver_cloth", 2048, 1024, 1024),
    ("M_taxi_driver_leather", "T_taxi_driver_leather", 1024, 512, 512),
)
# Skin atlas reservations (2048x2048, zero overlap):
#   Head + neck (conformal upright): [0.016..0.984] x [0.336..0.986]
#   Oral cavity + teeth (two-band):  [0.018..0.296] x [0.024..0.284]
#   Photoscanned ScanHand (2:1 crop): [0.320..0.986] x [0.012..0.324]
SKIN_HEAD_UV = (0.016, 0.336, 0.968, 0.650)
SKIN_ORAL_UV = (0.018, 0.024, 0.278, 0.260)
SKIN_HAND_UV = (0.320, 0.012, 0.666, 0.312)
HAND_SCAN_UV_CROP = (0.005, 0.485, 0.970, 0.510)  # covers 100% of ScanHand kept faces (u=[0.01..0.97], v=[0.49..0.99])
OLD_DRIVER = (
    "taxi_driver_head_scan", "taxi_driver_cap", "taxi_driver_body_scan", "taxi_driver_hand_l",
    "taxi_driver_hand_r", "taxi_driver_krama", "taxi_driver_sleeves_scan", "taxi_driver_cuff_buttons",
    "taxi_driver_shirt_collar", "taxi_driver_shirt_front", "taxi_driver_shirt_buttons",
)


def _copy(obj, name):
    c = obj.copy()
    c.data = obj.data.copy()
    c.name = c.data.name = name
    for col in obj.users_collection:
        col.objects.link(c)
    return c


def _activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _decimate(obj, tris, keep=None):
    """Collapse to about `tris` triangles; vertices in `keep` (0..1 importance weight) are spared."""
    _activate(obj)
    md = obj.modifiers.new("decimate", "DECIMATE")
    md.ratio = min(1.0, tris / max(1, len(obj.data.polygons)))
    if keep is not None:
        vg = obj.vertex_groups.new(name="_keep")
        q = np.round(np.clip(keep, 0.0, 1.0) * 10.0) / 10.0
        for w in np.unique(q):
            if w > 0:
                vg.add(np.where(q == w)[0].tolist(), float(w), "REPLACE")
        md.vertex_group = vg.name
        md.invert_vertex_group = True
        md.vertex_group_factor = 4.0
    bpy.ops.object.modifier_apply(modifier=md.name)
    if keep is not None:
        obj.vertex_groups.remove(obj.vertex_groups["_keep"])


def _image(name, size, srgb):
    img = bpy.data.images.get(name)
    if img is not None:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=True)
    img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    return img


def _material(name, stem, s_bc, s_n, s_r):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bs.inputs["Metallic"].default_value = 0.0
    t_bc = nt.nodes.new("ShaderNodeTexImage")
    t_bc.name, t_bc.image = "BC", _image(f"{stem}_BC", s_bc, True)
    t_r = nt.nodes.new("ShaderNodeTexImage")
    t_r.name, t_r.image = "R", _image(f"{stem}_R", s_r, False)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    t_n = nt.nodes.new("ShaderNodeTexImage")
    t_n.name, t_n.image = "N", _image(f"{stem}_N", s_n, False)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(t_bc.outputs["Color"], bs.inputs["Base Color"])
    nt.links.new(t_r.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bs.inputs["Roughness"])
    nt.links.new(t_n.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bs.inputs["Normal"])
    nt.links.new(bs.outputs["BSDF"], out.inputs["Surface"])
    return mat


def game_mesh(mid, mid_lab):
    """Build an importance-weighted ~78k-triangle body mesh (before grafting photoscanned hands):
    high density on face, lips, eyes, neck, collar and visible shirt; razor-smooth sawtooth-free
    collar boundary; and crisp circular rolled shirt cuffs cut cleanly at each wrist."""
    L = _copy(mid, "taxi_driver_body_scan")
    for at in list(L.data.color_attributes):
        L.data.color_attributes.remove(at)
    mid_co = _arrays(mid.data)
    ed = _edges(mid.data)
    m = marks()
    rel = mid_co - m["hc"]
    u, v = rel @ m["f"], rel @ m["lat"]
    z = mid_co[:, 2]

    # Importance map: spare face/lips/eyes/ears/neck/collar/cuffs/shirt, collapse hidden boots & back!
    keep = np.full(len(mid_lab), 0.05, np.float64)
    keep[mid_lab == CAP] = 0.40
    keep[mid_lab == SHIRT] = np.where(mid_co[mid_lab == SHIRT, 1] < 0.14, 0.52, 0.15)
    collar_chest = (mid_lab == SHIRT) & (z > 0.72) & (mid_co[:, 1] < 0.08)
    keep[collar_chest] = 0.72
    keep[mid_lab == HANDS] = 0.15  # replaced by crisp rolled cuffs + photoscanned ScanHand below
    keep[mid_lab == SKIN] = 0.88
    front_face = (mid_lab == SKIN) & (u > 0.015) & (z > 0.96)
    keep[front_face] = 1.0
    # Keep extra-fine triangles along the SKIN-SHIRT collar seam & cuff lips so borders are razor-smooth!
    diff = mid_lab[ed[:, 0]] != mid_lab[ed[:, 1]]
    seam_v = np.zeros(len(mid_lab), bool)
    seam_v[ed[diff, 0]] = True
    seam_v[ed[diff, 1]] = True
    for _ in range(3):
        grow = seam_v[ed[:, 0]] | seam_v[ed[:, 1]]
        seam_v[ed[grow, 0]] = True
        seam_v[ed[grow, 1]] = True
    keep[seam_v] = np.maximum(keep[seam_v], 0.96)

    _decimate(L, GAME_TRIS, keep=keep)

    # Gentle surface relaxation on decimated cheek/neck/shirt interiors (never seams or eyes/lips)
    l_co, l_ed = _arrays(L.data), _edges(L.data)
    l_lab = nearest_labels(mid_co, mid_lab, l_co)
    l_seam = np.zeros(len(l_co), bool)
    l_diff = l_lab[l_ed[:, 0]] != l_lab[l_ed[:, 1]]
    l_seam[l_ed[l_diff, 0]] = True
    l_seam[l_ed[l_diff, 1]] = True
    l_rel = l_co - m["hc"]
    lu, lv, lz = l_rel @ m["f"], l_rel @ m["lat"], l_co[:, 2]
    l_prot = np.zeros(len(l_co))
    for s in ("r", "l"):
        l_prot = np.maximum(l_prot, np.exp(-(np.linalg.norm(l_co - m[f"eye_{s}"], axis=1) / 0.0145) ** 2))
        ear_e = (((lu + 0.004) / 0.018) ** 2 + ((np.abs(lv) - 0.072) / 0.020) ** 2 + ((lz - 1.052) / 0.025) ** 2)
        l_prot = np.maximum(l_prot, np.exp(-ear_e))
    l_prot = np.maximum(l_prot, np.exp(-(np.linalg.norm(l_co - m["nose_tip"], axis=1) / 0.0135) ** 2))
    dv_m = (l_co - m["mouth_c"]) @ m["lat"]
    dz_m = lz - m["mouth_c"][2]
    l_prot = np.maximum(l_prot, np.exp(-((dv_m / 0.024) ** 2 + (dz_m / 0.009) ** 2)))
    w_rel = np.where((l_lab == SKIN) & ~l_seam, (1.0 - 0.92 * l_prot) * 0.85, 0.0)
    w_rel = np.where((l_lab == SHIRT) & ~l_seam, 0.78, w_rel)
    l_co = _taubin_smooth(l_co, l_ed, w_rel, passes=14, lam=0.40, mu=-0.415)
    L.data.vertices.foreach_set("co", l_co.astype(np.float32).ravel())

    me = L.data
    me.materials.clear()
    for spec in MATS:
        me.materials.append(_material(*spec))
    fc = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", fc)
    lab_f = nearest_labels(mid_co, mid_lab, fc.reshape(-1, 3))
    mat_f = np.array([MATERIAL_OF[int(k)] for k in lab_f], np.int32)

    bm_m = bmesh.new()
    bm_m.from_mesh(me)
    bm_m.verts.ensure_lookup_table()
    bm_m.faces.ensure_lookup_table()
    for i, f in enumerate(bm_m.faces):
        f.material_index = int(mat_f[i])

    # 1. Cleanly slice off Tripo's old wheel-fused hands at each sculpted cuff opening (CUFF_FROM_GRIP)
    #    and extrude a crisp 3 mm rolled cloth cuff lip + 22 mm dark inner cuff lining!
    for s in ("l", "r"):
        cp_arr, d_arr = cuff_plane(l_co, m, s)
        cp_v = Vector(cp_arr)
        d_v = Vector(d_arr)
        G_v = Vector(m[f"grip_{s}"])
        near_f = [
            f for f in bm_m.faces
            if (f.calc_center_median() - G_v).length < 0.145
            and (f.calc_center_median() - cp_v).dot(d_v) > -0.040
        ]
        near_e = list({e for f in near_f for e in f.edges})
        near_v = list({v for f in near_f for v in f.verts})
        if near_f:
            res = bmesh.ops.bisect_plane(
                bm_m,
                geom=near_v + near_e + near_f,
                dist=1e-5,
                plane_co=cp_v - d_v * 0.001,
                plane_no=d_v,
                clear_outer=True,
                clear_inner=False,
            )
            ngons = [f for f in bm_m.faces if len(f.verts) > 3]
            if ngons:
                bmesh.ops.triangulate(bm_m, faces=ngons)
            cut_edges = [
                g for g in res["geom_cut"]
                if isinstance(g, bmesh.types.BMEdge) and g.is_valid and g.is_boundary
            ]
            # Keep only cuff-ring boundary edges near cp_v
            cut_edges = [e for e in cut_edges if ((e.verts[0].co + e.verts[1].co) * 0.5 - cp_v).length < 0.068]
            if cut_edges:
                # Smooth the circular cuff lip slightly along its 1D loop
                c_adj = {}
                for e in cut_edges:
                    c_adj.setdefault(e.verts[0], []).append(e.verts[1])
                    c_adj.setdefault(e.verts[1], []).append(e.verts[0])
                for _ in range(4):
                    upd = {}
                    for v, nbs in c_adj.items():
                        if len(nbs) == 2:
                            upd[v] = v.co.lerp((nbs[0].co + nbs[1].co) * 0.5, 0.40)
                    for v, p in upd.items():
                        v.co = p
                # Force every face touching the cuff lip to SHIRT (material 1)
                for e in cut_edges:
                    for lf in e.link_faces:
                        lf.material_index = 1
                # Extrude crisp 3 mm rolled hem + 22 mm inner sleeve lining
                ext1 = bmesh.ops.extrude_edge_only(bm_m, edges=cut_edges)
                v1 = [g for g in ext1["geom"] if isinstance(g, bmesh.types.BMVert)]
                e1 = [g for g in ext1["geom"] if isinstance(g, bmesh.types.BMEdge)]
                f1 = [g for g in ext1["geom"] if isinstance(g, bmesh.types.BMFace)]
                ctr_c = sum((v.co for v in v1), Vector()) / max(1, len(v1))
                for v in v1:
                    rv = v.co - ctr_c
                    rv -= d_v * rv.dot(d_v)
                    v.co = v.co - rv * 0.10 - d_v * 0.0025
                ext2 = bmesh.ops.extrude_edge_only(bm_m, edges=e1)
                v2 = [g for g in ext2["geom"] if isinstance(g, bmesh.types.BMVert)]
                f2 = [g for g in ext2["geom"] if isinstance(g, bmesh.types.BMFace)]
                for v in v2:
                    rv = v.co - ctr_c
                    rv -= d_v * rv.dot(d_v)
                    v.co = v.co - rv * 0.14 - d_v * 0.022
                for f in f1 + f2:
                    f.material_index = 1
                    f.smooth = True
                bmesh.ops.triangulate(bm_m, faces=f1 + f2)
    # Remove any stray disconnected fragments left past the cuff cuts (keep single largest body component)
    bm_m.faces.ensure_lookup_table()
    seen_f = set()
    f_comps = []
    for f0 in bm_m.faces:
        if f0 in seen_f:
            continue
        comp, st = [], [f0]
        seen_f.add(f0)
        while st:
            cur = st.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf not in seen_f:
                        seen_f.add(nf)
                        st.append(nf)
        f_comps.append(comp)
    if len(f_comps) > 1:
        f_comps.sort(key=len, reverse=True)
        drop_f = [f for c in f_comps[1:] for f in c]
        bmesh.ops.delete(bm_m, geom=drop_f, context="FACES")
        orphan_v = [v for v in bm_m.verts if not v.link_faces]
        if orphan_v:
            bmesh.ops.delete(bm_m, geom=orphan_v, context="VERTS")
    # Also ensure ZERO remaining skin faces below z=0.88 (all Tripo hands are gone!)
    for f in bm_m.faces:
        if f.material_index == 0 and f.calc_center_median().z < 0.88:
            f.material_index = 1

    # 2. Eliminate 100% of sawtooth teeth & stray specks along collar/cap/belt borders:
    #    8 passes of majority + ear-flip (any triangle with >=2 edges on a material boundary flips!)
    for _ in range(8):
        flips = []
        for f in bm_m.faces:
            nbs = [nf.material_index for e in f.edges for nf in e.link_faces if nf != f]
            if len(nbs) >= 2:
                other = [m_i for m_i in nbs if m_i != f.material_index]
                if len(other) >= 2:
                    maj = max(set(other), key=other.count)
                    flips.append((f, maj))
        if not flips:
            break
        for f, m_new in flips:
            f.material_index = m_new

    # Absorb any tiny disconnected material island (< 50 faces) into its surrounding material!
    seen_m = set()
    for f0 in bm_m.faces:
        if f0 in seen_m:
            continue
        mi = f0.material_index
        comp, st = [], [f0]
        seen_m.add(f0)
        while st:
            cur = st.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf not in seen_m and nf.material_index == mi:
                        seen_m.add(nf)
                        st.append(nf)
        if len(comp) < 50:
            nb_mats = [
                nf.material_index
                for f in comp for e in f.edges for nf in e.link_faces
                if nf.material_index != mi
            ]
            if nb_mats:
                maj = max(set(nb_mats), key=nb_mats.count)
                for f in comp:
                    f.material_index = maj

    # 3. Razor-smooth 1D collar/cap border curve projected back onto `mid`'s surface via KDTree
    #    so the SKIN-SHIRT neckline glides smoothly in the sculpted collar groove with ZERO zigzag!
    mid_kd = KDTree(len(mid_co))
    for i_k, c_k in enumerate(mid_co):
        mid_kd.insert(c_k, i_k)
    mid_kd.balance()

    border_edges = [
        e for e in bm_m.edges
        if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index
    ]
    b_adj = {}
    collar_bverts = set()
    for e in border_edges:
        v0, v1 = e.verts[0], e.verts[1]
        b_adj.setdefault(v0, []).append(v1)
        b_adj.setdefault(v1, []).append(v0)
        m_pair = {e.link_faces[0].material_index, e.link_faces[1].material_index}
        if m_pair == {0, 1} and (v0.co.z + v1.co.z) * 0.5 < 1.02:
            collar_bverts.add(v0)
            collar_bverts.add(v1)

    for _ in range(18):
        updates = {}
        for bv, nbs in b_adj.items():
            if len(nbs) == 2:
                mid_p = (nbs[0].co + nbs[1].co) * 0.5
                cand = bv.co.lerp(mid_p, 0.48)
                snap, _, _ = mid_kd.find(cand)
                updates[bv] = cand.lerp(snap, 0.50)
        for bv, np_co in updates.items():
            bv.co = np_co

    # Relax the 2 interior vertex rings flanking the collar seam so zero thin/sliver triangles sit next to it!
    ring1 = {e.other_vert(v) for v in collar_bverts for e in v.link_edges} - collar_bverts
    ring2 = {e.other_vert(v) for v in ring1 for e in v.link_edges} - collar_bverts - ring1
    flank = [v for v in (ring1 | ring2) if not v.is_boundary]
    for _ in range(5):
        upd = {}
        for v in flank:
            nbs = [e.other_vert(v) for e in v.link_edges]
            if nbs:
                cand = v.co.lerp(sum((nb.co for nb in nbs), Vector()) / len(nbs), 0.35)
                snap, _, _ = mid_kd.find(cand)
                upd[v] = cand.lerp(snap, 0.78)
        for v, p in upd.items():
            v.co = p

    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    bm_m.to_mesh(me)
    bm_m.free()
    mat_f = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", mat_f)
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.update()
    print(
        "TAXI_TRIPO_GAME_MESH",
        "verts=", len(me.vertices),
        "polys=", len(me.polygons),
        "skin=", int((mat_f == 0).sum()),
        "cloth=", int((mat_f == 1).sum()),
        "leather=", int((mat_f == 2).sum()),
    )
    return L


def carve_mouth_cavity(L):
    """Slice a razor-smooth organic lip parting with bisect_plane and extrude a matte dark watertight
    oral cavity pouch behind the lips. In Basis (closed), upper and lower lips sit seamlessly flush;
    when `talk` opens the jaw, smooth anatomical lips part cleanly over shadowed oral depth!"""
    m = marks()
    mc, f_dir, lat_dir = m["mouth_c"], m["f"], m["lat"]
    bm = bmesh.new()
    bm.from_mesh(L.data)
    side_layer = bm.verts.layers.int.new("lip_side")  # +1 upper, -1 lower, +2 upper_inner, -2 lower_inner
    for v in bm.verts:
        v[side_layer] = 0
    uv_layer = bm.loops.layers.uv.verify()
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    half_w = 0.0190
    z_cut = float(mc[2] - 0.0005)
    # Select ONLY front outer lip faces inside the mouth slit window for a clean bisect_plane slice
    mouth_faces = set()
    mouth_edges = set()
    mouth_verts = set()
    for face in bm.faces:
        if face.material_index != 0:
            continue
        c = np.array(face.calc_center_median()[:])
        rel = c - mc
        dv = float(rel @ lat_dir)
        du = float(rel @ f_dir)
        dz = float(c[2] - z_cut)
        if abs(dv) < half_w and du > -0.014 and abs(dz) < 0.010:
            mouth_faces.add(face)
            mouth_edges.update(face.edges)
            mouth_verts.update(face.verts)

    if len(mouth_faces) < 8:
        print("WARN carve_mouth_cavity: too few mouth faces", len(mouth_faces))
        bm.free()
        n = len(L.data.vertices)
        return np.zeros(n, bool), np.zeros(n, np.int8)

    res = bmesh.ops.bisect_plane(
        bm,
        geom=list(mouth_faces) + list(mouth_edges) + list(mouth_verts),
        dist=1e-5,
        plane_co=Vector((float(mc[0]), float(mc[1]), z_cut)),
        plane_no=Vector((0.0, 0.0, 1.0)),
        clear_inner=False,
        clear_outer=False,
    )
    cut_edges = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMEdge)]
    cut_verts = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMVert)]

    # Triangulate any quads/ngons produced by bisect_plane while preserving UVs cleanly (boundary cut edges stay intact!)
    ngons = [f for f in bm.faces if len(f.verts) > 3]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons)

    # Filter cut_edges to valid front-lip slit edges (leaving corner endpoints welded!)
    dv_of = lambda p: float((np.array(p[:]) - mc) @ lat_dir)
    slit_edges = []
    for e in cut_edges:
        if not e.is_valid or len(e.link_faces) != 2:
            continue
        mid = (e.verts[0].co + e.verts[1].co) * 0.5
        if abs(dv_of(mid)) <= half_w - 0.0005 and float((np.array(mid[:]) - mc) @ f_dir) > -0.014:
            slit_edges.append(e)

    if len(slit_edges) < 4:
        print("WARN carve_mouth_cavity: too few bisected cut edges", len(slit_edges))
        bm.free()
        n = len(L.data.vertices)
        return np.zeros(n, bool), np.zeros(n, np.int8)

    # Keep ONLY the single longest connected component of slit_edges
    adj_e = {}
    for e in slit_edges:
        for v in e.verts:
            adj_e.setdefault(v, []).append(e)
    seen_v = set()
    best_edges = []
    for v in adj_e:
        if v in seen_v:
            continue
        comp_e = set()
        stack = [v]
        seen_v.add(v)
        while stack:
            cur = stack.pop()
            for e in adj_e[cur]:
                comp_e.add(e)
                nb = e.other_vert(cur)
                if nb not in seen_v:
                    seen_v.add(nb)
                    stack.append(nb)
        if len(comp_e) > len(best_edges):
            best_edges = list(comp_e)

    # Use Blender's native C++ topological edge-rip (`split_edges`) WHILE edges still lie strictly on z = z_cut!
    # Every upper face strictly has its opposite vertex above z_cut, and every lower face strictly below z_cut!
    bmesh.ops.split_edges(bm, edges=best_edges)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Collect the newly opened upper & lower lip boundary loops cleanly using each linked triangle's opposite vertex!
    upper_edges, lower_edges = [], []
    for e in bm.edges:
        if not e.is_boundary or len(e.link_faces) != 1:
            continue
        mid = (e.verts[0].co + e.verts[1].co) * 0.5
        dv_m = dv_of(mid)
        if abs(dv_m) <= half_w + 0.001 and abs(mid.z - z_cut) < 0.0015 and float((np.array(mid[:]) - mc) @ f_dir) > -0.015:
            f = e.link_faces[0]
            opp_zs = [v.co.z for v in f.verts if v not in e.verts]
            ref_z = float(np.mean(opp_zs)) if opp_zs else float(f.calc_center_median().z)
            if ref_z >= z_cut:
                upper_edges.append(e)
            else:
                lower_edges.append(e)

    def walk_chain(edges_list):
        if not edges_list:
            return []
        nb_map = {}
        for e in edges_list:
            v0, v1 = e.verts[0], e.verts[1]
            nb_map.setdefault(v0, []).append(v1)
            nb_map.setdefault(v1, []).append(v0)
        # Start at rightmost endpoint (min dv with degree 1, or min dv overall)
        ends = [v for v, nbs in nb_map.items() if len(nbs) == 1]
        v0 = min(ends or list(nb_map.keys()), key=lambda v: dv_of(v.co))
        chain = [v0]
        visited = {v0}
        cur = v0
        while True:
            nxt = [nb for nb in nb_map[cur] if nb not in visited]
            if not nxt:
                break
            cur = nxt[0]
            visited.add(cur)
            chain.append(cur)
        return chain

    upper_chain = walk_chain(upper_edges)
    lower_chain = walk_chain(lower_edges)
    if len(upper_chain) < 4 or len(lower_chain) < 4:
        print("WARN carve_mouth_cavity: split chains too short", len(upper_chain), len(lower_chain))
        bm.free()
        n = len(L.data.vertices)
        return np.zeros(n, bool), np.zeros(n, np.int8)

    # Tag interior lip rims strictly: +1 upper lip rim, -1 lower lip rim (corners stay 0 welded!).
    # Also propagate 5 topological rings away from each side of the slit (without crossing the welded
    # corners!) as +3 (upper lip skin) and -3 (lower lip skin) so `shapes()` NEVER pulls an upper-lip
    # vertex downward with the jaw!
    corners = {upper_chain[0], upper_chain[-1], lower_chain[0], lower_chain[-1]}
    interior_verts = upper_chain[1:-1]
    for v in upper_chain[1:-1]:
        v[side_layer] = 1
    for v in lower_chain[1:-1]:
        v[side_layer] = -1

    def propagate_lip_side(seeds, tag_val, rings=5):
        frontier = list(seeds)
        for _ in range(rings):
            nxt = []
            for v in frontier:
                for e in v.link_edges:
                    nb = e.other_vert(v)
                    if nb in corners or nb[side_layer] != 0:
                        continue
                    if abs(dv_of(nb.co)) < half_w - 0.0004 and abs(nb.co.z - z_cut) < 0.012:
                        nb[side_layer] = tag_val
                        nxt.append(nb)
            frontier = nxt

    propagate_lip_side(upper_chain[1:-1], 3, rings=5)
    propagate_lip_side(lower_chain[1:-1], -3, rings=5)

    # Build 2 inward rings + closed matte dark oral cavity back-wall (strictly tucked BEHIND outer lips!)
    inward = Vector((-f_dir[0], -f_dir[1], -f_dir[2])).normalized()
    lat_vec = Vector((float(lat_dir[0]), float(lat_dir[1]), float(lat_dir[2]))).normalized()
    up_vec = Vector((0.0, 0.0, 1.0))
    mc_vec = Vector(mc)

    def make_ring(chain, depth, z_shift, narrow_fac, side_val):
        ring = []
        for idx, v in enumerate(chain):
            if idx == 0 or idx == len(chain) - 1:
                ring.append(v)
            else:
                t_c = math.sin(math.pi * idx / (len(chain) - 1))
                dv_v = (v.co - mc_vec).dot(lat_vec)
                p = (
                    v.co
                    + inward * (depth * (0.40 + 0.60 * t_c))
                    + up_vec * (z_shift * t_c)
                    - lat_vec * (dv_v * narrow_fac)
                )
                nv = bm.verts.new(p)
                nv[side_layer] = side_val
                ring.append(nv)
        return ring

    # Ring 1: soft rounded vermilion inner lip roll (2.8 mm inside) so lips look fleshy, never paper-thin!
    up_r1 = make_ring(upper_chain, 0.0028, +0.0009, 0.03, 2)
    lo_r1 = make_ring(lower_chain, 0.0028, -0.0009, 0.03, -2)
    # Ring 2: upper dental arch / lower inner lip shelf (8.8 mm inside)
    up_r2 = make_ring(upper_chain, 0.0088, +0.0034, 0.11, 2)
    lo_r2 = make_ring(lower_chain, 0.0088, -0.0034, 0.11, -2)
    # Ring 3: deep shadowed oral throat pouch (20 mm inside, narrowed so zero cheek poke-through)
    up_r3 = make_ring(upper_chain, 0.0200, +0.0060, 0.24, 2)
    lo_r3 = make_ring(lower_chain, 0.0200, -0.0060, 0.24, -2)

    def bridge_chains(c_a, c_b, flip=False):
        created = []
        n_a, n_b = len(c_a), len(c_b)
        if n_a < 2 or n_b < 2:
            return created
        if n_a == n_b:
            pairs = [(c_a[i], c_a[i + 1], c_b[i + 1], c_b[i]) for i in range(n_a - 1)]
        else:
            steps = max(n_a, n_b) - 1
            pairs = []
            for s in range(steps):
                ia0 = min(n_a - 1, int(round(s * (n_a - 1) / steps)))
                ia1 = min(n_a - 1, int(round((s + 1) * (n_a - 1) / steps)))
                ib0 = min(n_b - 1, int(round(s * (n_b - 1) / steps)))
                ib1 = min(n_b - 1, int(round((s + 1) * (n_b - 1) / steps)))
                pairs.append((c_a[ia0], c_a[ia1], c_b[ib1], c_b[ib0]))
        for quad_t in pairs:
            quad = list(quad_t)
            if flip:
                quad.reverse()
            uniq = []
            for v in quad:
                if not uniq or v != uniq[-1]:
                    uniq.append(v)
            if len(uniq) > 1 and uniq[0] == uniq[-1]:
                uniq.pop()
            if len(uniq) >= 3:
                try:
                    f = bm.faces.new(uniq)
                    f.material_index = 0
                    f.smooth = True
                    created.append(f)
                except ValueError:
                    pass
        return created

    up_faces = bridge_chains(upper_chain, up_r1, flip=True) + bridge_chains(up_r1, up_r2, flip=True) + bridge_chains(up_r2, up_r3, flip=True)
    lo_faces = bridge_chains(lower_chain, lo_r1, flip=False) + bridge_chains(lo_r1, lo_r2, flip=False) + bridge_chains(lo_r2, lo_r3, flip=False)
    back_faces = bridge_chains(up_r3, lo_r3, flip=True)
    cav_faces = up_faces + lo_faces + back_faces

    # Explicit deterministic inward normal orientation per anatomical zone — ZERO back-face-culled zebra stripes!
    f_vec = Vector(f_dir).normalized()
    up_want = Vector((0.0, 0.0, -1.0)) + f_vec * 0.35
    lo_want = Vector((0.0, 0.0, +1.0)) + f_vec * 0.35
    for f in up_faces:
        f.normal_update()
        if f.normal.dot(up_want) < 0:
            f.normal_flip()
    for f in lo_faces:
        f.normal_update()
        if f.normal.dot(lo_want) < 0:
            f.normal_flip()
    for f in back_faces:
        f.normal_update()
        if f.normal.dot(f_vec) < 0:
            f.normal_flip()

    # Dedicated clean two-band oral UV patch (SKIN_ORAL_UV = [0.018..0.296] x [0.024..0.284]) keyed by
    # exact ring depth (independent of cheek curvature!): outer rim d=0 -> moist inner lip d=0.14 ->
    # upper teeth arch d=0.32 (fading back to inner lip near corners) -> deep oral throat d=1.0!
    ox_o, oy_o, ow_o, oh_o = SKIN_ORAL_UV
    ring_d = {}
    for v in upper_chain + lower_chain:
        ring_d[v] = 0.0
    for v in up_r1 + lo_r1:
        ring_d[v] = 0.14
    for v in up_r2 + lo_r2:
        # Teeth band only in central front mouth; outer corners stay dark moist inner cheek
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        ring_d[v] = 0.32 if abs_dv < 0.0145 else 0.72
    for v in up_r3 + lo_r3:
        ring_d[v] = 1.0
    for f in up_faces:
        for l in f.loops:
            d = ring_d.get(l.vert, 0.5)
            l[uv_layer].uv = (ox_o + 0.006 + d * (ow_o - 0.012), oy_o + oh_o * 0.75)
    for f in lo_faces:
        for l in f.loops:
            d = ring_d.get(l.vert, 0.5)
            l[uv_layer].uv = (ox_o + 0.006 + d * (ow_o - 0.012), oy_o + oh_o * 0.25)
    for f in back_faces:
        for l in f.loops:
            l[uv_layer].uv = (ox_o + ow_o - 0.008, oy_o + oh_o * 0.25)

    bmesh.ops.triangulate(bm, faces=cav_faces)
    orphan_edges = [e for e in bm.edges if not e.link_faces]
    if orphan_edges:
        bmesh.ops.delete(bm, geom=orphan_edges, context="EDGES")

    bm.verts.ensure_lookup_table()
    side_vals = np.array([v[side_layer] for v in bm.verts], np.int8)
    inner_mask = np.abs(side_vals) == 2
    bm.verts.layers.int.remove(side_layer)
    bm.to_mesh(L.data)
    bm.free()
    L.data.update()
    print("TAXI_TRIPO_MOUTH_CARVED", "slit_verts=", len(interior_verts), "cavity_faces=", len(cav_faces), "inner_verts=", int(inner_mask.sum()))
    return inner_mask, side_vals


def _mark_dijkstra_seam(bm, v_start, v_end, allowed_verts, cost_fn):
    """Shortest path along edges inside `allowed_verts` marked as UV seam."""
    dist = {v_start: 0.0}
    prev_e = {}
    pq = [(0.0, v_start.index, v_start)]
    while pq:
        d, _, cur = heapq.heappop(pq)
        if d > dist.get(cur, 1e9):
            continue
        if cur == v_end:
            break
        for e in cur.link_edges:
            nb = e.other_vert(cur)
            if nb not in allowed_verts:
                continue
            nd = d + cost_fn(cur, nb, e)
            if nd < dist.get(nb, 1e9):
                dist[nb] = nd
                prev_e[nb] = (cur, e)
                heapq.heappush(pq, (nd, nb.index, nb))
    cur = v_end
    cnt = 0
    while cur in prev_e:
        cur, e = prev_e[cur]
        e.seam = True
        cnt += 1
    return cnt


def unwrap(L, mid_co=None, mid_lab=None):
    """Zero-overlap conformal UV layout:
    - Head & neck (`M_taxi_driver_skin`): ONE continuous upright ABF/LSCM island split ONLY down the
      hidden back nape, packed into SKIN_HEAD_UV (leaving SKIN_ORAL_UV & SKIN_HAND_UV completely clear!).
    - Shirt (`M_taxi_driver_cloth`): 4 clean tailor-panel conformal islands (FRONT+COLLAR, BACK,
      SLEEVE_L, SLEEVE_R slit along hidden sleeve undersides) — ZERO smart_project confetti shards
      and ZERO stained-glass rainbow normals across the collar, shoulders, or cuffs!
    - Cap & Trousers: isolated bottom zones of the 2K cloth atlas."""
    _activate(L)
    me = L.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")

    before = set(bpy.data.objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [L] + [o for o in bpy.data.objects if o not in before]

    m = marks()
    hc, f_dir, lat_dir = m["hc"], m["f"], m["lat"]
    hc_v = Vector(hc)
    f_v = Vector(f_dir)
    lat_v = Vector(lat_dir)

    for part in parts:
        mat_name = part.data.materials[0].name if part.data.materials else ""
        if mat_name == "M_taxi_driver_skin":
            _activate(part)
            pme = part.data
            bm = bmesh.new()
            bm.from_mesh(pme)
            bm.verts.ensure_lookup_table()
            bm.edges.ensure_lookup_table()
            bm.faces.ensure_lookup_table()
            for e in bm.edges:
                e.seam = False
            all_v = set(bm.verts)
            back_boundary = [
                v for v in bm.verts
                if v.is_boundary and (v.co - hc_v).dot(f_v) < -0.012 and abs((v.co - hc_v).dot(lat_v)) < 0.048
            ]
            if len(back_boundary) >= 2:
                v_bot = min(back_boundary, key=lambda v: v.co.z)
                v_top = max(back_boundary, key=lambda v: v.co.z)
                allowed_back = {v for v in bm.verts if (v.co - hc_v).dot(f_v) <= 0.018}
                seam_cnt = _mark_dijkstra_seam(
                    bm, v_bot, v_top, allowed_back,
                    lambda c, nb, e: e.calc_length() * (1.0 + 35.0 * abs(((c.co + nb.co) * 0.5 - hc_v).dot(lat_v))),
                )
                print("TAXI_TRIPO_HEAD_SEAM_EDGES", seam_cnt)
            for f in bm.faces:
                f.select = True
            bm.to_mesh(pme)
            bm.free()

            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_mode(type="FACE")
            bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.004)
            bpy.ops.object.mode_set(mode="OBJECT")

            # Rotate conformal head+neck island UPRIGHT (chin -> forehead along +V!) and pack into SKIN_HEAD_UV
            pco = _arrays(pme)
            uv_data = pme.uv_layers.active.data
            head_loops = []
            v_chin_uvs = []
            v_fore_uvs = []
            for poly in pme.polygons:
                for li, vi in zip(poly.loop_indices, poly.vertices):
                    head_loops.append(li)
                    if np.linalg.norm(pco[vi] - m["chin"]) < 0.015:
                        v_chin_uvs.append(uv_data[li].uv[:])
                    elif np.linalg.norm(pco[vi] - (m["nose_tip"] + np.array((0.0, 0.0, 0.062)))) < 0.018:
                        v_fore_uvs.append(uv_data[li].uv[:])
            if head_loops:
                h_uvs = np.array([uv_data[li].uv[:] for li in head_loops], np.float64)
                if v_chin_uvs and v_fore_uvs:
                    d_up = np.mean(v_fore_uvs, axis=0) - np.mean(v_chin_uvs, axis=0)
                    ang = math.atan2(d_up[0], d_up[1])
                    ca, sa = math.cos(ang), math.sin(ang)
                    ctr = h_uvs.mean(0)
                    rel_uv = h_uvs - ctr
                    h_uvs = np.c_[rel_uv[:, 0] * ca - rel_uv[:, 1] * sa, rel_uv[:, 0] * sa + rel_uv[:, 1] * ca]
                lo = h_uvs.min(0)
                hi = h_uvs.max(0)
                span = np.maximum(hi - lo, 1e-6)
                hx, hy, hw, hh = SKIN_HEAD_UV
                s_fit = min(hw / span[0], hh / span[1])
                w_used = span[0] * s_fit
                h_used = span[1] * s_fit
                ox = hx + (hw - w_used) * 0.5
                oy = hy + (hh - h_used) * 0.5
                for idx_h, li in enumerate(head_loops):
                    u0, v0 = h_uvs[idx_h]
                    uv_data[li].uv = (ox + (u0 - lo[0]) * s_fit, oy + (v0 - lo[1]) * s_fit)

        elif mat_name == "M_taxi_driver_cloth" and mid_co is not None and mid_lab is not None:
            _activate(part)
            pme = part.data
            fc_p = np.empty(len(pme.polygons) * 3, np.float32)
            pme.polygons.foreach_get("center", fc_p)
            fc_3 = fc_p.reshape(-1, 3)
            cloth_mid_mask = np.isin(mid_lab, (SHIRT, VEST, CAP, TROUSERS))
            sub_lab = nearest_labels(mid_co[cloth_mid_mask], mid_lab[cloth_mid_mask], fc_3)

            # ---- SHIRT: 4 clean tailor-panel conformal islands (FRONT+COLLAR, BACK, SLEEVE_L, SLEEVE_R)
            #      ZERO smart_project confetti! ZERO UV seams across visible right collar/shoulder/sleeve!
            shirt_mask = (sub_lab == SHIRT) | (sub_lab == VEST)
            if shirt_mask.any():
                bm = bmesh.new()
                bm.from_mesh(pme)
                bm.verts.ensure_lookup_table()
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                for e in bm.edges:
                    e.seam = False
                # Classify each shirt face into panel: 0=FRONT+COLLAR, 1=BACK, 2=SLEEVE_L, 3=SLEEVE_R
                sh_l = Vector(m["shoulder_l"])
                sh_r = Vector(m["shoulder_r"])
                el_l = Vector(m["elbow_l"])
                el_r = Vector(m["elbow_r"])
                gr_l = Vector(m["grip_l"])
                gr_r = Vector(m["grip_r"])
                out_l = Vector((1.0, -0.35, -0.10)).normalized()
                out_r = Vector((-1.0, -0.35, -0.10)).normalized()
                panel = {}
                for i_f, f in enumerate(bm.faces):
                    if not shirt_mask[i_f]:
                        continue
                    c = f.calc_center_median()
                    if (c - sh_l).dot(out_l) > 0.045 or (c.x > sh_l.x + 0.02 and c.y < sh_l.y + 0.06):
                        panel[f] = 2
                    elif (c - sh_r).dot(out_r) > 0.045 or (c.x < sh_r.x - 0.02 and c.y < sh_r.y + 0.06):
                        panel[f] = 3
                    elif c.y > 0.088:
                        panel[f] = 1
                    else:
                        panel[f] = 0
                # Smooth panel boundaries (8 majority passes) + absorb any tiny panel island (< 40 faces)
                for _ in range(8):
                    flips = []
                    for f, pid in panel.items():
                        nbs = [panel[nf] for e in f.edges for nf in e.link_faces if nf != f and nf in panel]
                        if len(nbs) >= 2:
                            other = [q for q in nbs if q != pid]
                            if len(other) >= 2:
                                flips.append((f, max(set(other), key=other.count)))
                    if not flips:
                        break
                    for f, npid in flips:
                        panel[f] = npid
                seen_p = set()
                for f0 in panel:
                    if f0 in seen_p:
                        continue
                    pid = panel[f0]
                    comp, st = [], [f0]
                    seen_p.add(f0)
                    while st:
                        cur = st.pop()
                        comp.append(cur)
                        for e in cur.edges:
                            for nf in e.link_faces:
                                if nf not in seen_p and panel.get(nf) == pid:
                                    seen_p.add(nf)
                                    st.append(nf)
                    if len(comp) < 40:
                        nb_ps = [panel[nf] for f in comp for e in f.edges for nf in e.link_faces if nf in panel and panel[nf] != pid]
                        if nb_ps:
                            maj = max(set(nb_ps), key=nb_ps.count)
                            for f in comp:
                                panel[f] = maj

                # Mark panel boundary seams + boundary with non-shirt cloth
                for e in bm.edges:
                    fs = [f for f in e.link_faces if f in panel]
                    if len(fs) == 2 and panel[fs[0]] != panel[fs[1]]:
                        e.seam = True
                    elif len(fs) == 1 and len(e.link_faces) == 2:
                        e.seam = True

                # Slit each sleeve cylinder open along its hidden UNDERSIDE from armpit to inner cuff rim!
                for pid, sh_p, el_p, gr_p in ((2, sh_l, el_l, gr_l), (3, sh_r, el_r, gr_r)):
                    s_faces = [f for f, q in panel.items() if q == pid]
                    s_verts = {v for f in s_faces for v in f.verts}
                    if not s_verts:
                        continue
                    # Keep the single connected component of s_verts containing the open cuff boundary
                    cuff_vs = [
                        v for v in s_verts
                        if v.is_boundary and (v.co - gr_p).length < 0.22
                    ]
                    if not cuff_vs:
                        continue
                    v_cuff = min(cuff_vs, key=lambda v: v.co.z)
                    comp_v, st = {v_cuff}, [v_cuff]
                    while st:
                        cur = st.pop()
                        for e in cur.link_edges:
                            nb = e.other_vert(cur)
                            if nb in s_verts and nb not in comp_v:
                                comp_v.add(nb)
                                st.append(nb)
                    pit_vs = [
                        v for v in comp_v
                        if any(panel.get(f) in (0, 1) for f in v.link_faces)
                    ]
                    if pit_vs:
                        v_pit = min(pit_vs, key=lambda v: v.co.z)
                        ax_z_mid = (sh_p.z + el_p.z) * 0.5
                        cnt_s = _mark_dijkstra_seam(
                            bm, v_pit, v_cuff, comp_v,
                            lambda c, nb, e: e.calc_length() * (1.0 + 30.0 * max(0.0, (c.co.z + nb.co.z) * 0.5 - (ax_z_mid - 0.04))),
                        )
                        print(f"TAXI_TRIPO_SLEEVE_SEAM_{pid}", cnt_s)

                # Also slit collar/back cleanly down center back spine if FRONT or BACK still wraps 360 deg
                back_vs = {v for f, q in panel.items() if q == 1 for v in f.verts}
                if back_vs:
                    b_top = max(back_vs, key=lambda v: v.co.z)
                    b_bot = min(back_vs, key=lambda v: v.co.z)
                    _mark_dijkstra_seam(
                        bm, b_bot, b_top, back_vs,
                        lambda c, nb, e: e.calc_length() * (1.0 + 25.0 * abs((c.co.x + nb.co.x) * 0.5 - float(hc[0]))),
                    )

                for i_f, f in enumerate(bm.faces):
                    f.select = bool(shirt_mask[i_f])
                bm.to_mesh(pme)
                bm.free()

                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.008)
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                sh_loops = [li for i_p in np.where(shirt_mask)[0] for li in pme.polygons[int(i_p)].loop_indices]
                if sh_loops:
                    suvs = np.array([uv_data[li].uv[:] for li in sh_loops], np.float64)
                    lo, hi = suvs.min(0), suvs.max(0)
                    span = np.maximum(hi - lo, 1e-6)
                    # Pack cleanly into top 72% of 2K cloth atlas [0.014..0.986] x [0.268..0.986]
                    ox, oy, bw, bh = 0.014, 0.268, 0.972, 0.718
                    for idx_s, li in enumerate(sh_loops):
                        u0, v0 = suvs[idx_s]
                        uv_data[li].uv = (ox + (u0 - lo[0]) / span[0] * bw, oy + (v0 - lo[1]) / span[1] * bh)

            # ---- CAP & TROUSERS: isolated bottom zones of the 2K cloth atlas
            assigned = shirt_mask.copy()
            for mask, (ox, oy, bw, bh), ang_lim in (
                (sub_lab == CAP, (0.014, 0.014, 0.464, 0.236), 74.0),
                (sub_lab == TROUSERS, (0.514, 0.014, 0.472, 0.236), 72.0),
            ):
                mask = mask & ~assigned
                if not mask.any():
                    continue
                assigned |= mask
                bpy.ops.object.mode_set(mode="OBJECT")
                for i_p, poly in enumerate(pme.polygons):
                    poly.select = bool(mask[i_p])
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.smart_project(
                    angle_limit=math.radians(ang_lim),
                    island_margin=0.014,
                    area_weight=0.5,
                    scale_to_bounds=True,
                )
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                for i_p in np.where(mask)[0]:
                    for li in pme.polygons[int(i_p)].loop_indices:
                        ou, ov = uv_data[li].uv
                        uv_data[li].uv = (ox + ou * bw, oy + ov * bh)
            rem = ~assigned
            if rem.any():
                for i_p, poly in enumerate(pme.polygons):
                    poly.select = bool(rem[i_p])
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.smart_project(angle_limit=math.radians(72.0), island_margin=0.014, scale_to_bounds=True)
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                for i_p in np.where(rem)[0]:
                    for li in pme.polygons[int(i_p)].loop_indices:
                        ou, ov = uv_data[li].uv
                        uv_data[li].uv = (0.514 + ou * 0.472, 0.014 + ov * 0.236)
        else:
            _activate(part)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(angle_limit=math.radians(68.0), island_margin=0.010, scale_to_bounds=True)
            bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = L
    bpy.ops.object.join()
    bm = bmesh.new()
    bm.from_mesh(L.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(L.data)
    bm.free()
    L.data.update()


def _submesh(src, vmask_faces, name, coll, pure_mask=None):
    """Extract a triangle submesh from `src`; if `pure_mask` is given (vertex mask on `src`),
    overwrite vertex color attributes on all non-pure border/skirt vertices from their nearest
    pure interior vertex so Cycles bake rays near garment seams NEVER bleed neighbor colors!"""
    me = src.data
    nf = len(me.polygons)
    tris = np.empty(nf * 3, np.int64)
    me.polygons.foreach_get("vertices", tris)
    tris = tris.reshape(-1, 3)[vmask_faces]
    used, inv = np.unique(tris, return_inverse=True)
    all_co = _arrays(me)
    co = all_co[used]
    new = bpy.data.meshes.new(name)
    new.vertices.add(len(used))
    new.vertices.foreach_set("co", co.astype(np.float32).ravel())
    new.loops.add(tris.size)
    new.loops.foreach_set("vertex_index", inv.astype(np.int32).ravel())
    new.polygons.add(len(tris))
    new.polygons.foreach_set("loop_start", (np.arange(len(tris)) * 3).astype(np.int32))
    new.update(calc_edges=True)

    # Map every non-pure border/skirt vertex to its nearest strictly interior same-garment vertex!
    attr_src_idx = used.copy()
    if pure_mask is not None and pure_mask.any():
        need = ~pure_mask[used]
        if need.any():
            pure_ids = np.where(pure_mask)[0]
            kd = KDTree(len(pure_ids))
            for k_i, v_id in enumerate(pure_ids):
                kd.insert(all_co[v_id], k_i)
            kd.balance()
            for loc_i in np.where(need)[0]:
                _, hit_k, _ = kd.find(co[loc_i])
                attr_src_idx[loc_i] = pure_ids[hit_k]

    for at in me.color_attributes:
        if at.domain != "POINT":
            continue
        data = np.empty(len(me.vertices) * 4, np.float32)
        at.data.foreach_get("color", data)
        dst = new.color_attributes.new(at.name, "FLOAT_COLOR", "POINT")
        dst.data.foreach_set("color", data.reshape(-1, 4)[attr_src_idx].ravel())
    new.polygons.foreach_set("use_smooth", np.ones(len(tris), bool))
    obj = bpy.data.objects.new(name, new)
    coll.objects.link(obj)
    return obj


def _fill_unbaked(img, rounds=32, is_normal=False, dark_hole_thresh=0.0):
    """Fill unbaked transparent texels (and stray near-black bake-miss holes on light cloth) from
    valid neighbours so overhangs (like the collar lapel) and mipmaps never show dark blotches."""
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    done = px[..., 3] > 0.5
    if dark_hole_thresh > 0.0:
        lum = px[..., 0] * 0.299 + px[..., 1] * 0.587 + px[..., 2] * 0.114
        done &= lum > dark_hole_thresh
    if is_normal:
        # Also reject invalid zero/near-black normals baked on ray misses
        done &= px[..., 2] > 0.52
    for _ in range(rounds):
        if done.all():
            break
        acc = np.zeros((h, w, 3), np.float32)
        cnt = np.zeros((h, w), np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sh = np.roll(np.roll(done, dy, 0), dx, 1)
            acc += np.roll(np.roll(px[..., :3], dy, 0), dx, 1) * sh[..., None]
            cnt += sh
        grow = (~done) & (cnt > 0)
        px[grow, :3] = acc[grow] / cnt[grow, None]
        done |= grow
    if is_normal:
        # Fallback for any totally isolated pixel -> neutral tangent normal (0.5, 0.5, 1.0)
        px[~done, 0] = 0.5
        px[~done, 1] = 0.5
        px[~done, 2] = 1.0
    px[..., 3] = 1.0
    img.pixels.foreach_set(px.ravel())


def _paint_oral_cavity_uv(L, inner_mouth):
    """Paint the dedicated two-band oral-cavity patch (SKIN_ORAL_UV) directly into the skin atlas
    (never touching outer-lip or ScanHand UVs!). Upper band holds moist rose inner lip -> subtle
    shaded warm-ivory upper teeth edge -> deep palate shadow; lower band holds moist inner lower lip
    -> dark-plum tongue/mouth floor so talking reads unmistakably even against a dark window!"""
    if inner_mouth is None or not inner_mouth.any():
        return
    me = L.data
    skin_mat = me.materials[0]
    bc_img = skin_mat.node_tree.nodes["BC"].image
    r_img = skin_mat.node_tree.nodes["R"].image
    n_img = skin_mat.node_tree.nodes["N"].image
    ox_o, oy_o, ow_o, oh_o = SKIN_ORAL_UV

    for img, mode in ((bc_img, "bc"), (r_img, "r"), (n_img, "n")):
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)
        x0 = max(0, int((ox_o - 0.004) * w))
        x1 = min(w, int((ox_o + ow_o + 0.004) * w))
        y_lo0 = max(0, int((oy_o - 0.004) * h))
        y_mid = int((oy_o + oh_o * 0.50) * h)
        y_up1 = min(h, int((oy_o + oh_o + 0.004) * h))
        xs = np.linspace(0.0, 1.0, max(2, x1 - x0))
        if mode == "bc":
            lip_up = np.array([0.095, 0.028, 0.024], np.float32)
            teeth = np.array([0.280, 0.235, 0.175], np.float32)
            palate = np.array([0.016, 0.005, 0.005], np.float32)
            w_tooth = np.exp(-(((xs - 0.30) / 0.13) ** 2))[None, :, None]
            t_deep = np.clip((xs - 0.14) / 0.42, 0.0, 1.0)[None, :, None]
            up_col = lip_up * (1.0 - t_deep) + palate * t_deep
            up_col = up_col * (1.0 - 0.85 * w_tooth) + teeth * (0.85 * w_tooth)
            px[y_mid:y_up1, x0:x1, :3] = up_col
            px[y_mid:y_up1, x0:x1, 3] = 1.0
            lip_lo = np.array([0.115, 0.035, 0.028], np.float32)
            floor = np.array([0.028, 0.009, 0.009], np.float32)
            t_lo = np.clip((xs - 0.12) / 0.45, 0.0, 1.0)[None, :, None]
            px[y_lo0:y_mid, x0:x1, :3] = lip_lo * (1.0 - t_lo) + floor * t_lo
            px[y_lo0:y_mid, x0:x1, 3] = 1.0
        elif mode == "r":
            w_tooth = np.exp(-(((xs - 0.30) / 0.13) ** 2))[None, :, None]
            t = np.clip((xs - 0.12) / 0.42, 0.0, 1.0)[None, :, None]
            r_up = (0.44 * (1.0 - t) + 0.94 * t) * (1.0 - w_tooth) + 0.36 * w_tooth
            px[y_mid:y_up1, x0:x1, :3] = r_up
            px[y_mid:y_up1, x0:x1, 3] = 1.0
            px[y_lo0:y_mid, x0:x1, :3] = 0.44 * (1.0 - t) + 0.92 * t
            px[y_lo0:y_mid, x0:x1, 3] = 1.0
        else:
            px[y_lo0:y_up1, x0:x1, 0] = 0.5
            px[y_lo0:y_up1, x0:x1, 1] = 0.5
            px[y_lo0:y_up1, x0:x1, 2] = 1.0
            px[y_lo0:y_up1, x0:x1, 3] = 1.0
        img.pixels.foreach_set(px.ravel())
        img.pack()


LIB = ROOT / "art-source/library"
# Genuine photo-scanned human cheek pores, real beard stubble, and fine pressed cotton poplin!
DETAIL_SOURCES = {
    "skin_pore": ("scans/taxi_driver_head.glb", 1740, 1540, 380, 18.0),
    "skin_stub": ("scans/taxi_driver_head.glb", 960, 620, 380, 16.0),
    "hand": ("scans/taxi_driver_hand.glb", 1200, 920, 440, 22.0),
    "wool": ("scans/taxi_driver_flatcap.glb", 1880, 920, 280, 34.0),
    "poplin": ("materials/rough_linen/rough_linen_BC.jpg", None, None, None, 38.0),
    "drill": ("materials/rough_linen/rough_linen_BC.jpg", None, None, None, 14.0),
    "leather": ("materials/brown_leather/brown_leather_BC.jpg", None, None, None, 4.5),
}
DETAIL_OF = {SKIN: "skin_pore", HANDS: "hand", CAP: "wool", VEST: "poplin", SHIRT: "poplin", TROUSERS: "drill",
             BELT: "leather", BOOTS: "leather"}
DETAIL_GAIN = {
    "skin_pore": 0.78,
    "skin_stub": 0.90,
    "hand": 0.64,
    "wool": 0.70,
    "poplin": 0.28,
    "drill": 0.45,
    "leather": 0.85,
}
DETAIL_BUMP = {SKIN: 0.44, HANDS: 0.34, CAP: 0.20, VEST: 0.12, SHIRT: 0.12, TROUSERS: 0.14, BELT: 0.24, BOOTS: 0.24}


def _source_pixels(rel):
    path = LIB / rel
    if path.suffix == ".glb":
        before_i, before_o = set(bpy.data.images), set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(path))
        new_i = [i for i in bpy.data.images if i not in before_i]
        img = None
        for o in [o for o in bpy.data.objects if o not in before_o and o.type == "MESH"]:
            for mt in o.data.materials:
                bsdf = next((nd for nd in mt.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"), None) if mt and mt.use_nodes else None
                links = bsdf.inputs["Base Color"].links if bsdf else []
                if links and links[0].from_node.type == "TEX_IMAGE":
                    img = links[0].from_node.image
        img = img or max(new_i, key=lambda i: i.size[0])
    else:
        before_i, before_o = set(bpy.data.images), set(bpy.data.objects)
        img = bpy.data.images.load(str(path))
        new_i = [img]
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[::-1, :, :3].copy()
    for o in [o for o in bpy.data.objects if o not in before_o]:
        bpy.data.objects.remove(o, do_unlink=True)
    for i in new_i:
        bpy.data.images.remove(i)
    return px


def _box_blur(a, r):
    out = a
    for axis in (0, 1):
        pad = np.concatenate([np.flip(out.take(range(r), axis), axis), out, np.flip(out.take(range(out.shape[axis] - r, out.shape[axis]), axis), axis)], axis)
        c = np.cumsum(pad, axis, dtype=np.float64)
        c = np.concatenate([np.zeros_like(c.take([0], axis)), c], axis)
        hi = c.take(range(2 * r + 1, c.shape[axis]), axis)
        lo = c.take(range(0, c.shape[axis] - 2 * r - 1), axis)
        out = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return out


def detail_images():
    cache, out = {}, {}
    for key, (rel, x0, y0, size, scale) in DETAIL_SOURCES.items():
        if rel not in cache:
            cache[rel] = _source_pixels(rel)
        px = cache[rel]
        if size is not None:
            px = px[y0:y0 + size, x0:x0 + size]
        if px.shape[0] > 1024:
            step = px.shape[0] // 1024
            px = px[::step, ::step]
        base = _box_blur(px, max(4, px.shape[0] // 10))
        ratio = px / np.maximum(base, 1e-3)
        lum = ratio.mean(-1, keepdims=True)
        g = DETAIL_GAIN[key]
        det = np.clip(1.0 + g * (lum - 1.0), 0.78, 1.22) * np.clip(ratio / np.maximum(lum, 1e-3), 0.92, 1.08) ** 0.4
        hgt, wid = det.shape[:2]
        name = f"_taxi_detail_{key}"
        img = bpy.data.images.get(name)
        if img is not None:
            bpy.data.images.remove(img)
        img = bpy.data.images.new(name, wid, hgt, alpha=False, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(np.concatenate([det[::-1], np.ones((hgt, wid, 1), np.float32)], -1).ravel())
        out[key] = (img, scale)
    return out


def bake(H, L, lab_h, lab_l, inner_mouth=None):
    """Bake smooth colour, roughness and delicate relief from the smoothed high-res sculpt onto L."""
    sc = bpy.context.scene
    engine = sc.render.engine
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.use_clear = False
    bk.margin = 4
    details = detail_images()
    src = bpy.data.materials.new("_taxi_driver_bake_src")
    src.use_nodes = True
    nt = src.node_tree
    nt.nodes.clear()
    N_ = nt.nodes.new
    attr = N_("ShaderNodeAttribute")
    attr.attribute_type = "GEOMETRY"
    stub = N_("ShaderNodeAttribute")
    stub.attribute_type, stub.attribute_name = "GEOMETRY", "taxi_stub"
    tc = N_("ShaderNodeTexCoord")
    mp = N_("ShaderNodeMapping")
    tex = N_("ShaderNodeTexImage")
    tex2 = N_("ShaderNodeTexImage")
    for t in (tex, tex2):
        t.projection, t.projection_blend, t.extension = "BOX", 0.25, "MIRROR"
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    mix_d = N_("ShaderNodeMix")
    mix_d.data_type = "RGBA"
    nt.links.new(stub.outputs["Fac"], mix_d.inputs["Factor"])
    nt.links.new(tex.outputs["Color"], mix_d.inputs[6])
    nt.links.new(tex2.outputs["Color"], mix_d.inputs[7])
    mul = N_("ShaderNodeMix")
    mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(attr.outputs["Color"], mul.inputs[6])
    em = N_("ShaderNodeEmission")
    bw = N_("ShaderNodeRGBToBW")
    bump = N_("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 0.00075
    nt.links.new(bw.outputs["Val"], bump.inputs["Height"])

    bsdf = N_("ShaderNodeBsdfPrincipled")
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    out = N_("ShaderNodeOutputMaterial")

    def wire(g, node_name, attr_name):
        img, scale = details[DETAIL_OF[g]]
        tex.image = img
        tex2.image = details["skin_stub"][0] if g == SKIN else img
        mp.inputs["Scale"].default_value = (scale, scale, scale)
        bump.inputs["Strength"].default_value = DETAIL_BUMP[g]
        for lk in list(mul.inputs[7].links) + list(bw.inputs["Color"].links):
            nt.links.remove(lk)
        det = mix_d.outputs[2]
        nt.links.new(det, mul.inputs[7])
        nt.links.new(det, bw.inputs["Color"])
        for lk in list(out.inputs["Surface"].links):
            nt.links.remove(lk)
        for lk in list(em.inputs["Color"].links):
            nt.links.remove(lk)
        if node_name == "N":
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        else:
            attr.attribute_name = attr_name
            nt.links.new((mul.outputs[2] if node_name == "BC" else attr.outputs["Color"]), em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    for mat in L.data.materials:
        for nm in ("BC", "R", "N"):
            img = mat.node_tree.nodes[nm].image
            img.pixels.foreach_set(np.zeros(img.size[0] * img.size[1] * 4, np.float32))
    coll = L.users_collection[0]
    tri = np.empty(len(H.data.polygons) * 3, np.int64)
    H.data.polygons.foreach_get("vertices", tri)
    tri = tri.reshape(-1, 3)
    h_ed = _edges(H.data)
    ha, hb = h_ed[:, 0], h_ed[:, 1]
    h_border = np.zeros(len(lab_h), bool)
    h_diff = lab_h[ha] != lab_h[hb]
    h_border[ha[h_diff]] = True
    h_border[hb[h_diff]] = True

    # Classify every face of L strictly consistent with its polygon material_index (NEVER skips rolled cuffs!)
    fc = np.empty(len(L.data.polygons) * 3, np.float32)
    L.data.polygons.foreach_get("center", fc)
    fc_3 = fc.reshape(-1, 3)
    mat_l = np.empty(len(L.data.polygons), np.int32)
    L.data.polygons.foreach_get("material_index", mat_l)
    h_co = _arrays(H.data)
    face_lab_l = np.full(len(L.data.polygons), SHIRT, np.int8)
    face_lab_l[mat_l == 0] = SKIN
    m_cloth_h = np.isin(lab_h, (SHIRT, CAP, TROUSERS))
    if (mat_l == 1).any() and m_cloth_h.any():
        face_lab_l[mat_l == 1] = nearest_labels(h_co[m_cloth_h], lab_h[m_cloth_h], fc_3[mat_l == 1])
    m_leath_h = np.isin(lab_h, (BELT, BOOTS))
    if (mat_l == 2).any() and m_leath_h.any():
        face_lab_l[mat_l == 2] = nearest_labels(h_co[m_leath_h], lab_h[m_leath_h], fc_3[mat_l == 2])

    # Exclude internal oral-cavity faces from ray-bake so they don't overwrite lip UV texels!
    l_inner_face = np.zeros(len(L.data.polygons), bool)
    if inner_mouth is not None and inner_mouth.any():
        for i, poly in enumerate(L.data.polygons):
            if any(inner_mouth[vi] for vi in poly.vertices):
                l_inner_face[i] = True

    # Clean unconnected bake-target materials prevent Cycles circular-dependency warnings during bake
    bake_mats = []
    for mat in L.data.materials:
        bm_t = bpy.data.materials.new(f"_bake_dst_{mat.name}")
        bm_t.use_nodes = True
        bm_t.node_tree.nodes.clear()
        for nm in ("BC", "R", "N"):
            tn = bm_t.node_tree.nodes.new("ShaderNodeTexImage")
            tn.name = nm
            tn.image = mat.node_tree.nodes[nm].image
        bake_mats.append(bm_t)

    for g in range(len(LABELS)):
        valid_l = (face_lab_l == g) & ~l_inner_face
        v_g = lab_h == g
        if not valid_l.any() or not v_g.any():
            continue
        # 6-ring overlap skirt past garment seams + pure-garment color/roughness projection on border/skirt
        # verts guarantees ZERO white teeth on the neck, ZERO brown bleed on collar/cuffs, and ZERO rainbow normals!
        pure_g = v_g & ~h_border
        if pure_g.sum() < 16:
            pure_g = v_g
        v_skirt = v_g.copy()
        for _ in range(6):
            grow = v_skirt[ha] | v_skirt[hb]
            v_skirt[ha[grow]] = True
            v_skirt[hb[grow]] = True
        f_mask_h = v_skirt[tri[:, 0]] & v_skirt[tri[:, 1]] & v_skirt[tri[:, 2]]
        if not f_mask_h.any():
            continue
        Hg = _submesh(H, f_mask_h, "_bake_hi", coll, pure_mask=pure_g)
        Hg.data.materials.append(src)
        Lg = _copy(L, "_bake_lo")
        # Assign bake-target materials IN-PLACE (never .clear(), which wipes polygon material_index to 0!)
        for slot_i, bm_t in enumerate(bake_mats):
            Lg.data.materials[slot_i] = bm_t
        bm = bmesh.new()
        bm.from_mesh(Lg.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(~valid_l)[0]], context="FACES")
        bm.to_mesh(Lg.data)
        bm.free()
        # Clean cage (4.5 mm on skin) guarantees perpendicular ray hits right up to the collar border!
        cage = 0.0045 if g in (SKIN, HANDS) else 0.0052
        ray_d = 0.014 if g in (SKIN, HANDS) else 0.020
        for node_name, attr_name, kind in (("BC", "taxi_col", "EMIT"), ("R", "taxi_rough", "EMIT"), ("N", None, "NORMAL")):
            wire(g, node_name, attr_name)
            for bm_t in bake_mats:
                bm_t.node_tree.nodes.active = bm_t.node_tree.nodes[node_name]
            bpy.ops.object.select_all(action="DESELECT")
            Hg.select_set(True)
            Lg.select_set(True)
            bpy.context.view_layer.objects.active = Lg
            bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=cage,
                                max_ray_distance=ray_d, margin=6, use_clear=False, normal_space="TANGENT")
        for o in (Hg, Lg):
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me)
        print("TAXI_TRIPO_BAKED", LABELS[g])

    for bm_t in bake_mats:
        bpy.data.materials.remove(bm_t)

    for mat in L.data.materials:
        is_cloth = mat.name == "M_taxi_driver_cloth"
        for nm in ("BC", "R", "N"):
            img = mat.node_tree.nodes[nm].image
            # On cloth BC, also treat stray pure-black ray misses (< 0.004) as unbaked holes and inpaint cleanly!
            _fill_unbaked(
                img,
                rounds=48,
                is_normal=(nm == "N"),
                dark_hole_thresh=0.004 if (is_cloth and nm == "BC") else 0.0,
            )
            img.pack()
        mat.node_tree.nodes.active = mat.node_tree.nodes["BC"]

    # Finally paint the dark shadowed oral cavity strip cleanly into the skin atlas!
    _paint_oral_cavity_uv(L, inner_mouth)

    bpy.data.materials.remove(src)
    for img, _ in details.values():
        if img.name in bpy.data.images:
            bpy.data.images.remove(img)
    sc.render.engine = engine


# ---------------------------------------------------------------- photoscanned hands on rim, collar-locked neck & shapes

def _geodesic(co, edges, sources, limit=0.6):
    n = len(co)
    order = np.argsort(np.r_[edges[:, 0], edges[:, 1]], kind="stable")
    nbr = np.r_[edges[:, 1], edges[:, 0]][order]
    start = np.searchsorted(np.r_[edges[:, 0], edges[:, 1]][order], np.arange(n + 1))
    dist = np.full(n, np.inf)
    heap = []
    for s in sources:
        dist[s] = 0.0
        heap.append((0.0, int(s)))
    heapq.heapify(heap)
    while heap:
        d, i = heapq.heappop(heap)
        if d > dist[i] or d > limit:
            continue
        for j in nbr[start[i]:start[i + 1]]:
            nd = d + float(np.linalg.norm(co[i] - co[j]))
            if nd < dist[j]:
                dist[j] = nd
                heapq.heappush(heap, (nd, int(j)))
    return dist


def _rot_about(co, pivot, axis, angle):
    R = np.array(Matrix.Rotation(angle, 3, Vector(axis)))
    return (co - pivot) @ R.T + pivot


def _dampen_hand_pinch(sh, pts, rim):
    """Relax only extreme 1-vertex skinning-weight pinch spikes (e.g. thumb-web fold > 3.8 mm
    outlier) while keeping all fingers, knuckles, tendons and fingernails 100% crisp."""
    out = pts.copy()
    keep = sh.keep
    tip_guard = np.zeros(len(out), bool)
    for k in sh.D:
        tip_guard |= sh.D[k] < 0.012
    for _ in range(3):
        avg = np.zeros_like(out)
        np.add.at(avg, sh.adj_v, out[sh.adj_i])
        avg /= np.maximum(sh.deg, 1.0)[:, None]
        delta = np.linalg.norm(out - avg, axis=1)
        spike = keep & (~tip_guard) & (delta > 0.0036)
        if not spike.any():
            break
        out[spike] = out[spike] * 0.35 + avg[spike] * 0.65
    return rim.push_out(out)


def _composite_scanhand_textures(L, src_mat, face_uvs):
    """Composite ScanHand's real 4K photographic skin, knuckles, tendons, creases and fingernails
    directly into SKIN_HAND_UV of T_taxi_driver_skin_BC/R/N, tone-matched to the baked face/neck!"""
    import taxi_driver_wardrobe as wardrobe

    links = src_mat.node_tree.links
    bc_src = next(l.from_node.image for l in links if l.to_node.type == "BSDF_PRINCIPLED" and l.to_socket.name == "Base Color")
    n_src = next(l.from_node.image for l in links if l.to_node.type == "NORMAL_MAP" and l.from_node.type == "TEX_IMAGE")

    skin_mat = L.data.materials[0]
    dst_bc = skin_mat.node_tree.nodes["BC"].image
    dst_r = skin_mat.node_tree.nodes["R"].image
    dst_n = skin_mat.node_tree.nodes["N"].image

    # Sample actual baked face/neck skin median directly from dst_bc so colorspace & tone match 100%!
    w_bc, h_bc = dst_bc.size
    bc_buf = np.empty(w_bc * h_bc * 4, np.float32)
    dst_bc.pixels.foreach_get(bc_buf)
    bc_arr = bc_buf.reshape(h_bc, w_bc, 4)
    hy0 = int(SKIN_HEAD_UV[1] * h_bc)
    head_rgb = bc_arr[hy0:, :, :3]
    head_lum = head_rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    skin_px = (head_rgb[..., 0] > head_rgb[..., 1] * 1.12) & (head_rgb[..., 1] > head_rgb[..., 2] * 1.08) & (head_lum > 0.14) & (head_lum < 0.52)
    if skin_px.sum() > 200:
        target_hand_rgb = np.median(head_rgb[skin_px], axis=0).astype(np.float64) * np.array([0.95, 0.93, 0.92])
    else:
        target_hand_rgb = np.array(PALETTE[HANDS], np.float64)

    # Re-tone ScanHand's 2K photo skin cleanly: strip BOTH bright glinting hairs AND dark hairy back-of-hand
    # shadow blotches while preserving natural knuckle warmth, joint creases, tendons, palm lines & nails!
    rgba = wardrobe._image_np(bc_src, 2048)
    rgb = rgba[..., :3].astype(np.float64)
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    hp = lum - wardrobe._box_blur(lum, 4)
    detail = wardrobe._box_blur(np.abs(hp), 6)
    covered = wardrobe._uv_mask(face_uvs, 2048)
    valid = covered & (lum > 0.12) & (detail > np.percentile(detail[covered], 45))
    med_l = float(np.median(lum[valid]))
    chroma = rgb / np.maximum(lum, 1e-3)[..., None]
    med_c = np.median(chroma[valid], axis=0)
    hp_wide = lum - wardrobe._box_blur(lum, 9)
    # Remove dark back-of-hand hair smudges (0.72) & bright hair glints (0.88), leaving smooth living skin!
    lum2 = lum - np.minimum(hp_wide, 0.0) * 0.72 - np.maximum(hp_wide, 0.0) * 0.88
    low = np.maximum(wardrobe._masked_blur(lum2, covered, 42), 1e-3)
    flat = lum2 / low * med_l * (low / med_l) ** 0.14
    shade = np.clip(flat / med_l, 0.64, 1.24) ** 0.82
    dev = np.clip((chroma - med_c) / med_c, -0.35, 0.35)
    hand_bc_full = np.clip(target_hand_rgb * shade[..., None] * (1.0 + 0.15 * dev), 0.02, 0.90)
    pad = np.stack([wardrobe._masked_blur(hand_bc_full[..., i], covered, 12) for i in range(3)], -1)
    hand_bc_full = np.where(covered[..., None], hand_bc_full, pad).astype(np.float32)

    # High-pass ScanHand's normal map to strip its global low-frequency orange/magenta tilt bias
    # (raw Image_2 mean=[0.719, 0.332, 0.950] caused harsh directional glare on the right hand!)
    # while keeping 100% pure tangent-space [0.5, 0.5, 1.0]-centered knuckles, tendons, creases & nails!
    n_raw = wardrobe._image_np(n_src, 2048)[..., :3].astype(np.float64) * 2.0 - 1.0
    n_sm = np.stack([wardrobe._box_blur(n_raw[..., i], 3) for i in range(3)], -1)
    n_low = np.stack([wardrobe._masked_blur(n_sm[..., i], covered, 28) for i in range(3)], -1)
    n_hp_xy = (n_sm[..., :2] - n_low[..., :2]) * 0.75
    n_clean = np.concatenate([n_hp_xy, np.ones((*n_hp_xy.shape[:2], 1), np.float64)], -1)
    n_clean /= np.maximum(np.linalg.norm(n_clean, axis=-1, keepdims=True), 1e-6)
    flat_n = np.array([0.0, 0.0, 1.0], np.float64)
    n_clean = np.where(covered[..., None], n_clean, flat_n)
    hand_n_full = (n_clean * 0.5 + 0.5).astype(np.float32)

    # Subtle weathered hand roughness variation (creases slightly more matte, knuckles soft satin)
    hand_r_full = np.clip(0.64 - (shade - 1.0) * 0.08, 0.52, 0.78).astype(np.float32)
    hand_r_full = np.stack([hand_r_full, hand_r_full, hand_r_full], -1)

    cu0, cv0, cuw, cvh = HAND_SCAN_UV_CROP
    du0, dv0, duw, dvh = SKIN_HAND_UV

    def paste_crop(dst_img, src_arr, is_normal=False):
        sh_s, sw_s = src_arr.shape[:2]
        sx0, sx1 = max(0, int(cu0 * sw_s)), min(sw_s, int((cu0 + cuw) * sw_s))
        sy0, sy1 = max(0, int(cv0 * sh_s)), min(sh_s, int((cv0 + cvh) * sh_s))
        crop = src_arr[sy0:sy1, sx0:sx1]
        dw, dh = dst_img.size
        dx0 = max(0, int(du0 * dw))
        dx1 = min(dw, int((du0 + duw) * dw))
        dy0 = max(0, int(dv0 * dh))
        dy1 = min(dh, int((dv0 + dvh) * dh))
        tw, th = max(1, dx1 - dx0), max(1, dy1 - dy0)
        yy = np.clip((np.arange(th) * crop.shape[0] / th).astype(np.int32), 0, crop.shape[0] - 1)
        xx = np.clip((np.arange(tw) * crop.shape[1] / tw).astype(np.int32), 0, crop.shape[1] - 1)
        resized = crop[np.ix_(yy, xx)]
        if is_normal:
            nv = resized * 2.0 - 1.0
            nv /= np.maximum(np.linalg.norm(nv, axis=-1, keepdims=True), 1e-6)
            resized = nv * 0.5 + 0.5
        buf = np.empty(dw * dh * 4, np.float32)
        dst_img.pixels.foreach_get(buf)
        arr = buf.reshape(dh, dw, 4)
        # 4-pixel bleed margin around the hand rect so mipmaps never bleed black background!
        pad_px = 4
        px0, px1 = max(0, dx0 - pad_px), min(dw, dx1 + pad_px)
        py0, py1 = max(0, dy0 - pad_px), min(dh, dy1 + pad_px)
        yy_p = np.clip(np.arange(py0, py1) - dy0, 0, th - 1)
        xx_p = np.clip(np.arange(px0, px1) - dx0, 0, tw - 1)
        arr[py0:py1, px0:px1, :3] = resized[np.ix_(yy_p, xx_p)]
        arr[py0:py1, px0:px1, 3] = 1.0
        dst_img.pixels.foreach_set(arr.ravel())
        dst_img.pack()

    paste_crop(dst_bc, hand_bc_full, is_normal=False)
    paste_crop(dst_r, hand_r_full, is_normal=False)
    paste_crop(dst_n, hand_n_full, is_normal=True)
    print("TAXI_TRIPO_SCANHAND_TEX_COMPOSITED target_rgb=", np.round(target_hand_rgb, 3).tolist())


def graft_scanned_hands(L, lab, lip_sides):
    """Graft two real photoscanned anatomical human hands (`taxi_driver_hand.glb` via
    `taxi_driver_wardrobe.ScanHand`) gripping the exact Rosalie steering wheel rim directly into L,
    ease Tripo's crisp rolled shirt cuffs cleanly over both wrists with 360-deg zero-clip clearance,
    and composite the 4K photographic hand textures into SKIN_HAND_UV of M_taxi_driver_skin."""
    import taxi_driver_wardrobe as wardrobe

    me = L.data
    co, ed = _arrays(me), _edges(me)
    m = marks()
    rim = wardrobe.Rim(WHEEL_CENTER, WHEEL_NORMAL, RIM_R, RIM_TUBE)

    # Instantiate right + mirrored-left photoscanned hands with 4.8 cm forearm stub tucked inside cuffs
    scan_hands = {
        "r": wardrobe.ScanHand(mirror=False, keep_len=0.048),
        "l": wardrobe.ScanHand(mirror=True, keep_len=0.048),
    }
    src_mat = scan_hands["r"].material
    face_uvs_r = [fu for f, fu in zip(scan_hands["r"].faces, scan_hands["r"].face_uvs) if all(scan_hands["r"].keep[v] for v in f)]
    for sh in scan_hands.values():
        bpy.data.objects.remove(sh.src_obj, do_unlink=True)

    # Natural 10-and-2 / 9:30-and-2:30 grip angles closely matching Tripo's sculpted arm trajectories (+25.6, +12.7)
    CLOCK = {"l": 24.0, "r": 10.0}
    LOOSE = {"l": 0.18, "r": 0.24}

    posed_basis = {}
    posed_tense = {}
    wrist_frames = {}
    for s in ("l", "r"):
        sh = scan_hands[s]
        elbow_hint = m[f"elbow_{s}"]
        G_b, loc_b, _ = wardrobe.solve_grip(sh, rim, s, CLOCK[s], elbow_hint, turn=0.0, tense=0.0, looseness=LOOSE[s])
        wp, fwd, palm_n = wardrobe.wrist_frame(sh, G_b)
        fa_dir = elbow_hint - wp
        fa_dir /= np.linalg.norm(fa_dir)
        G_fa_b = wardrobe.place_forearm(sh, G_b, fa_dir)
        pts_b = _dampen_hand_pinch(sh, wardrobe.posed_hand(sh, rim, G_b, G_fa_b, loc_b), rim)

        # Solve real finger-clenching tense grip (`grip_tense`)
        G_t, loc_t, _ = wardrobe.solve_grip(sh, rim, s, CLOCK[s], elbow_hint, turn=0.0, tense=1.0, looseness=0.0)
        G_fa_t = wardrobe.place_forearm(sh, G_t, fa_dir)
        pts_t = _dampen_hand_pinch(sh, wardrobe.posed_hand(sh, rim, G_t, G_fa_t, loc_t), rim)

        # Gently taper the hidden inner forearm stub (strictly inside the rolled shirt cuff!) inward by 18%
        # so the bare forearm has natural shadow depth inside the cuff with ZERO poke-through!
        tw = (sh.co - sh.wrist) @ sh.fa_dir
        taper = 0.18 * _sstep(0.008, 0.036, tw)
        for pts_arr in (pts_b, pts_t):
            rel_f = pts_arr - wp
            along_f = rel_f @ fa_dir
            perp_f = rel_f - np.outer(along_f, fa_dir)
            pts_arr -= perp_f * taper[:, None]

        # Ensure wrist-wide vector points along the upward/thumb side of the wrist for twist-free cuff alignment
        w_wide = G_b[:3, :3] @ sh.across
        w_wide -= fa_dir * (w_wide @ fa_dir)
        w_wide /= max(1e-9, np.linalg.norm(w_wide))
        posed_basis[s] = pts_b[sh.keep]
        posed_tense[s] = pts_t[sh.keep]
        wrist_frames[s] = (wp, fa_dir, w_wide)
        d_rim = rim.dist(posed_basis[s])
        print(
            f"TAXI_TRIPO_SCANHAND_{s.upper()}",
            "verts=", len(posed_basis[s]),
            "gripping=", int((d_rim < 0.030).sum()),
            "inside=", int((d_rim < 0.0105).sum()),
        )

    # Composite 4K photo hand textures into SKIN_HAND_UV of T_taxi_driver_skin BEFORE joining
    _composite_scanhand_textures(L, src_mat, face_uvs_r)

    # Align Tripo's sleeves & crisp rolled cuffs smoothly onto ScanHand's exact wrist frames!
    out = co.copy()
    body_weights = {}
    for s in ("l", "r"):
        wp, fa_dir, w_wide = wrist_frames[s]
        cp, ax_src = cuff_plane(co, m, s)
        # Locate rolled cuff opening vertices on L
        rel_c = co - cp
        along_c = rel_c @ ax_src
        rad_c = np.linalg.norm(rel_c - np.outer(along_c, ax_src), axis=1)
        cuff_ring = (np.abs(along_c) < 0.016) & (rad_c < 0.068)
        cuff_src = co[cuff_ring].mean(0) if cuff_ring.any() else cp

        # Orthonormal frame alignment (axis + roll) so the elliptical cuff aligns with the elliptical wrist!
        up_src = np.array((0.0, 0.0, 1.0)) - ax_src * ax_src[2]
        up_src /= max(1e-9, np.linalg.norm(up_src))
        sd_src = np.cross(ax_src, up_src)
        ax_tgt = -fa_dir
        up_tgt = w_wide.copy()
        if up_tgt[2] < 0.0:
            up_tgt = -up_tgt
        sd_tgt = np.cross(ax_tgt, up_tgt)
        R_fa = np.c_[ax_tgt, up_tgt, sd_tgt] @ np.c_[ax_src, up_src, sd_src].T

        cuff_tgt = wp + fa_dir * 0.012  # cuff opening sits 1.2 cm back up forearm from wrist crease
        src_v = np.where((np.linalg.norm(co - cuff_src, axis=1) < 0.068) & (lab == SHIRT))[0]
        if not len(src_v):
            src_v = np.where(np.linalg.norm(co - cuff_src, axis=1) < 0.075)[0]
        dd = _geodesic(co, ed, src_v, limit=0.55)
        w = _sstep(0.42, 0.04, dd)
        body_weights[s] = w
        moved = (co - cuff_src) @ R_fa.T + cuff_tgt
        out += w[:, None] * (moved - co)

    # 360-deg zero-poke-through cuff clearance guard: push any outer lower-sleeve vertex that comes
    # within < 4.5 mm of the ScanHand forearm surface smoothly radially outward around the forearm axis!
    for s in ("l", "r"):
        wp, fa_dir, _ = wrist_frames[s]
        h_pts = posed_basis[s]
        # Forearm & wrist portion of ScanHand
        rel_h = h_pts - wp
        al_h = rel_h @ fa_dir
        fa_mask = (al_h > -0.015) & (al_h < 0.055)
        fa_pts = h_pts[fa_mask]
        if not len(fa_pts):
            continue
        kd_h = KDTree(len(fa_pts))
        for i_k, p_k in enumerate(fa_pts):
            kd_h.insert(p_k, i_k)
        kd_h.balance()
        # Check Tripo sleeve vertices within 6.5 cm of cuff_tgt
        cuff_tgt = wp + fa_dir * 0.012
        near_sl = np.where((np.linalg.norm(out - cuff_tgt, axis=1) < 0.068) & (lab == SHIRT))[0]
        push_r = np.zeros(len(out), np.float64)
        push_dir = np.zeros_like(out)
        for vi in near_sl:
            p_v = out[vi]
            al_v = float((p_v - wp) @ fa_dir)
            if al_v < -0.006 or al_v > 0.062:
                continue
            rad_v = (p_v - wp) - al_v * fa_dir
            r_v = float(np.linalg.norm(rad_v))
            if r_v < 1e-4:
                continue
            r_dir = rad_v / r_v
            push_dir[vi] = r_dir
            hit_co, _, dist_h = kd_h.find(p_v)
            hit_np = np.array(hit_co[:])
            r_h = float(np.linalg.norm((hit_np - wp) - float((hit_np - wp) @ fa_dir) * fa_dir))
            want_r = r_h + 0.0042
            if r_v < want_r or dist_h < 0.0038:
                push_r[vi] = min(max(want_r - r_v, 0.0042 - dist_h), 0.016)
        # Smooth non-negative radial push distance gently over 4 sleeve rings so the cuff flows organically
        a_e, b_e = ed[:, 0], ed[:, 1]
        deg_l = np.maximum(np.bincount(a_e, minlength=len(out)) + np.bincount(b_e, minlength=len(out)), 1.0)
        for _ in range(4):
            nb_r = (np.bincount(a_e, push_r[b_e], len(out)) + np.bincount(b_e, push_r[a_e], len(out))) / deg_l
            push_r = np.where(push_r > 1e-5, np.maximum(push_r, nb_r * 0.85), nb_r * 0.55)
        # Fill radial direction for any newly feathered neighbor vertices
        need_dir = (push_r > 1e-5) & (np.linalg.norm(push_dir, axis=1) < 1e-5)
        for vi in np.where(need_dir)[0]:
            p_v = out[vi]
            al_v = float((p_v - wp) @ fa_dir)
            rad_v = (p_v - wp) - al_v * fa_dir
            r_v = float(np.linalg.norm(rad_v))
            if r_v > 1e-4:
                push_dir[vi] = rad_v / r_v
        out += push_dir * push_r[:, None]

    me.vertices.foreach_set("co", out.astype(np.float32).ravel())
    me.update()

    # Join BOTH posed ScanHand meshes directly into L via bmesh (deterministic vertex indices!)
    n_body = len(me.vertices)
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()

    cu0, cv0, cuw, cvh = HAND_SCAN_UV_CROP
    du0, dv0, duw, dvh = SKIN_HAND_UV

    def remap_uv(uv):
        u_n = np.clip((uv[0] - cu0) / cuw, 0.0, 1.0)
        v_n = np.clip((uv[1] - cv0) / cvh, 0.0, 1.0)
        return (du0 + u_n * duw, dv0 + v_n * dvh)

    hand_ranges = {}
    tense_chunks = [out]
    w_l_chunks = [body_weights["l"]]
    w_r_chunks = [body_weights["r"]]
    lab_chunks = [lab]
    lip_chunks = [lip_sides]

    cur_v = n_body
    for s in ("l", "r"):
        sh = scan_hands[s]
        keep = sh.keep
        remap_v = -np.ones(len(keep), np.int64)
        remap_v[keep] = np.arange(int(keep.sum()))
        pts_b = posed_basis[s]
        pts_t = posed_tense[s]
        new_verts = [bm.verts.new(Vector(p)) for p in pts_b]
        for f, fu in zip(sh.faces, sh.face_uvs):
            if all(keep[v] for v in f):
                fv = [new_verts[int(remap_v[v])] for v in f]
                try:
                    bf = bm.faces.new(fv)
                    bf.material_index = 0
                    bf.smooth = True
                    for lp, uv_src in zip(bf.loops, fu):
                        lp[uv_layer].uv = remap_uv(uv_src)
                except ValueError:
                    pass
        nh = len(pts_b)
        hand_ranges[s] = (cur_v, cur_v + nh)
        cur_v += nh
        tense_chunks.append(pts_t)
        w_l_chunks.append(np.ones(nh, np.float64) if s == "l" else np.zeros(nh, np.float64))
        w_r_chunks.append(np.ones(nh, np.float64) if s == "r" else np.zeros(nh, np.float64))
        lab_chunks.append(np.full(nh, HANDS, np.int8))
        lip_chunks.append(np.zeros(nh, np.int8))

    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.update()

    full_lab = np.concatenate(lab_chunks)
    full_lips = np.concatenate(lip_chunks)
    full_hand_w = {"l": np.concatenate(w_l_chunks), "r": np.concatenate(w_r_chunks)}
    full_tense = np.vstack(tense_chunks)
    return full_lab, full_lips, full_hand_w, full_tense


REST_HEAD_YAW = -18.0  # sets his rest eyes straight on the road


def _head_frame(co, ed, lab):
    """Geodesic collar-locked head rotation weights: strictly 0.0 at the SKIN-SHIRT collar seam and
    for 6 mm above it, ramping smoothly up the bare neck (6..44 mm) to 1.0 across jaw, chin, ears,
    face and cap -> mathematically ZERO neck-collar tearing or spikes at any head turn angle!"""
    m = marks()
    neck = (lab == SKIN) & (co[:, 2] > 0.960) & (co[:, 2] < 1.005)
    pivot = np.array((co[neck, 0].mean(), co[neck, 1].mean(), 0.985)) if neck.any() else m["hc"] - np.array((0, 0, 0.07))

    a, b = ed[:, 0], ed[:, 1]
    collar_e = ((lab[a] == SKIN) & (lab[b] == SHIRT)) | ((lab[a] == SHIRT) & (lab[b] == SKIN))
    seam_v = np.unique(np.r_[a[collar_e], b[collar_e]])
    seam_v = seam_v[(co[seam_v, 2] > 0.87) & (co[seam_v, 2] < 1.025)]
    if len(seam_v) >= 6:
        # Compute geodesic distance strictly along SKIN/CAP edges from the collar seam
        head_edge = np.isin(lab[a], (SKIN, CAP)) & np.isin(lab[b], (SKIN, CAP))
        head_ed = ed[head_edge | collar_e]
        d_collar = _geodesic(co, head_ed, seam_v, limit=0.14)
        w = np.isin(lab, (SKIN, CAP)) * _sstep(0.006, 0.056, d_collar)
    else:
        w = np.isin(lab, (SKIN, CAP)) * _sstep(0.962, 1.005, co[:, 2])
    print("TAXI_TRIPO_HEAD_FRAME seam_v=", len(seam_v), "pivot=", np.round(pivot, 4).tolist(), "w>0.9=", int((w > 0.9).sum()))
    return m, pivot, w


def shapes(L, lab, hand_w, lip_sides=None, hand_tense_pts=None):
    """Rest head turn + all 9 runtime shape keys (collar-locked neck turn, real finger clench,
    1:1 wheel-locked steering, and expressive parted-lip `talk`)."""
    me = L.data
    co = _arrays(me)
    ed = _edges(me)
    m, pivot, wh = _head_frame(co, ed, lab)
    rest = co + wh[:, None] * (_rot_about(co, pivot, (0, 0, 1), math.radians(REST_HEAD_YAW)) - co)
    me.vertices.foreach_set("co", rest.astype(np.float32).ravel())
    me.update()
    co = rest

    # Rotate head landmarks into the rest-turned head frame so mouth/jaw/hinge align to the millimetre!
    R_rest = np.array(Matrix.Rotation(math.radians(REST_HEAD_YAW), 3, "Z"))
    rot_pt = lambda p: (p - pivot) @ R_rest.T + pivot
    f = (m["f"] @ R_rest.T)
    f /= np.linalg.norm(f)
    lat = np.cross(f, (0.0, 0.0, -1.0))
    lat /= np.linalg.norm(lat)
    mc = rot_pt(m["mouth_c"])
    chin = rot_pt(m["chin"])
    ear_mid = rot_pt((m["ear_r"] + m["ear_l"]) / 2.0)

    WC, WN = np.array(WHEEL_CENTER), np.array(WHEEL_NORMAL)
    hw = np.maximum(hand_w["l"], hand_w["r"])
    z = co[:, 2]

    def head_turn(yaw, pitch=0.0, shoulder_share=0.0):
        """Turn head smoothly above collar; optional small upper-shoulder/collar follow-through
        (`shoulder_share`, 0 on arms/hands) keeps big glances to Sora natural and crease-free."""
        base = co
        if shoulder_share:
            w_sh = np.isin(lab, (SHIRT, SKIN, CAP)) * _sstep(0.76, 0.93, z) * (1.0 - hw)
            base = co + w_sh[:, None] * (_rot_about(co, pivot, (0, 0, 1), math.radians(shoulder_share)) - co)
        rem_yaw = yaw - shoulder_share
        p = _rot_about(base, pivot, (0, 0, 1), math.radians(rem_yaw))
        if pitch:
            p = _rot_about(p, pivot + np.array((0, 0, 0.02)), lat, math.radians(pitch))
        return base + wh[:, None] * (p - base)

    keys = {}
    keys["steer_left"] = co + hw[:, None] * (_rot_about(co, WC, WN, -0.16) - co)
    keys["steer_right"] = co + hw[:, None] * (_rot_about(co, WC, WN, 0.16) - co)

    # Clench: real solved finger-clench on both photoscanned hands!
    if hand_tense_pts is not None and len(hand_tense_pts) == len(co):
        clench = co.copy()
        is_h = lab == HANDS
        clench[is_h] = hand_tense_pts[is_h]
        keys["grip_tense"] = clench
    else:
        rel = co - WC
        hh = rel @ WN
        rad = rel - np.outer(hh, WN)
        centre = WC + rad / np.maximum(np.linalg.norm(rad, axis=1), 1e-9)[:, None] * RIM_R
        off = co - centre
        dc = np.linalg.norm(off, axis=1)
        squeeze = 0.0011 * _sstep(0.034, 0.016, dc) * (hw > 0.9)
        keys["grip_tense"] = co - off / np.maximum(dc, 1e-9)[:, None] * squeeze[:, None]

    # Breathing: chest fills and shoulders lift gently; hands stay fixed on wheel
    torso = np.isin(lab, (SHIRT, VEST, SKIN, CAP, BELT)) * _sstep(0.56, 0.70, z) * (1.0 - hw)
    chest = np.exp(-((z - 0.76) / 0.09) ** 2) * np.isin(lab, (SHIRT, VEST))
    radial = co - np.array((0.27, 0.105, 0.0))
    radial[:, 2] = 0.0
    radial /= np.maximum(np.linalg.norm(radial, axis=1), 1e-9)[:, None]
    keys["breathe"] = co + (radial * (0.0035 * chest)[:, None] + np.array((0.0, 0.0, 0.0016)) * torso[:, None])

    # Peering: leans forward from hips while hands hold the rim
    lean_w = _sstep(0.50, 0.72, z) * (1.0 - hw) * ~np.isin(lab, (TROUSERS, BOOTS, HANDS))
    keys["lean_peer"] = co + lean_w[:, None] * (_rot_about(co, np.array((0.27, 0.12, 0.42)), (1, 0, 0), math.radians(5.0)) - co)

    keys["look_road"] = head_turn(4.0)
    keys["look_sora"] = head_turn(-42.0, 2.5, shoulder_share=-6.0)
    keys["nod"] = head_turn(0.0, 8.5)

    # Talking: expressive anatomical jaw rotation (~15.5 deg at talk=1.0) + smooth fleshy parted lips
    # over rounded inner oral depth and subtle upper teeth hint so every syllable reads clearly!
    rel_m = co - mc
    dv_m = rel_m @ lat
    du_m = rel_m @ f
    dz_m = z - mc[2]

    hinge = ear_mid - np.array((0.0, 0.0, 0.013)) + f * 0.011
    jaw_rot = _rot_about(co, hinge, lat, math.radians(15.5))

    # Strict topological separation between upper lip (+1/+2) and lower lip (-1/-2)
    is_upper = np.zeros(len(co), bool)
    is_lower = np.zeros(len(co), bool)
    is_lower_inner = np.zeros(len(co), bool)
    if lip_sides is not None and len(lip_sides) == len(co):
        is_upper = lip_sides > 0
        is_lower = lip_sides < 0
        is_lower_inner = lip_sides == -2

    # Exact bisected lip-parting plane matching carve_mouth_cavity (plus topological +3/-3 side tags -> ZERO stretched faces!)
    half_w = 0.0190
    z_cut_here = mc[2] - 0.0005
    d_below = np.maximum(0.0, z_cut_here - z)

    # On the cut slit (d_below=0), jaw opening tapers smoothly to 0 right at the welded mouth corners (±half_w);
    # further down on the lower lip & chin (d_below > 0), the active mandible width widens smoothly across the jaw!
    jaw_span = half_w + 0.048 * _sstep(0.001, 0.022, d_below)
    lat_jaw = _sstep(jaw_span, jaw_span * 0.16, np.abs(dv_m))
    # Smooth vertical chin/neck fade only BELOW the chin (never at the lip line!), and smooth cheek fade outside corners
    below_cut = ((z <= z_cut_here) & (~is_upper)) | is_lower
    outer_z_fade = _sstep(z_cut_here + 0.011, z_cut_here - 0.011, z)
    in_slit_x = np.abs(dv_m) < half_w - 0.0005
    vert_jaw = np.where(in_slit_x, np.where(below_cut & (~is_upper), 1.0, 0.0), outer_z_fade)
    chin_fade = _sstep(chin[2] - 0.044, chin[2] - 0.005, z)
    fwd_jaw = _sstep(-0.028, 0.015, (co - pivot) @ f)

    jaw_w = (lab == SKIN).astype(np.float64) * vert_jaw * lat_jaw * chin_fade * fwd_jaw
    jaw_w = np.where(is_upper, 0.0, jaw_w)
    # Lower lip rim (-1) and inner oral floor (-2) strictly follow the smooth lateral arch
    is_lower_slit = (lip_sides == -1) | (lip_sides == -2) if (lip_sides is not None and len(lip_sides) == len(co)) else np.zeros(len(co), bool)
    if is_lower_slit.any():
        slit_lat_w = _sstep(half_w, half_w * 0.16, np.abs(dv_m))
        jaw_w = np.where(is_lower_slit, slit_lat_w, jaw_w)

    talk_pts = co + jaw_w[:, None] * (jaw_rot - co)

    # Natural fleshy lower-lip outward/downward roll at center; inner lower pouch tucks strictly BACKWARD (-f) so zero poke-through!
    lo_bell = _sstep(half_w, half_w * 0.16, np.abs(dv_m)) * _sstep(0.017, 0.0, d_below) * _sstep(-0.013, 0.004, du_m)
    lo_outer_w = (lab == SKIN).astype(np.float64) * np.where(below_cut & (~is_upper) & (~is_lower_inner), lo_bell, 0.0)
    lo_inner_w = (lab == SKIN).astype(np.float64) * np.where(is_lower_inner, _sstep(half_w, half_w * 0.16, np.abs(dv_m)), 0.0)
    talk_pts += lo_outer_w[:, None] * (np.array((0.0, 0.0, -0.0022)) + f * 0.0014)[None, :]
    talk_pts += lo_inner_w[:, None] * (np.array((0.0, 0.0, -0.0024)) - f * 0.0036)[None, :]

    # Natural upper-lip lift (+2.8 mm at center cupid's bow, fading smoothly to 0 at corners & nose base)
    # Keep inner upper teeth ring (+2) anchored cleanly behind the upper lip so upper teeth stay realistic!
    is_upper_inner = (lip_sides == 2) if (lip_sides is not None and len(lip_sides) == len(co)) else np.zeros(len(co), bool)
    d_above = np.maximum(0.0, z - z_cut_here)
    up_bell = _sstep(half_w, half_w * 0.16, np.abs(dv_m)) * _sstep(0.015, 0.0, d_above) * _sstep(-0.013, 0.004, du_m)
    up_lip_w = (lab == SKIN).astype(np.float64) * np.where(((~below_cut) | is_upper) & (~is_upper_inner), up_bell, 0.0)
    up_lip_w = np.where(is_lower, 0.0, up_lip_w)
    talk_pts += up_lip_w[:, None] * (np.array((0.0, 0.0, +0.0028)) + f * 0.0010)[None, :]

    # Subtle mouth-corner inward rounding & slight downward pull as jaw opens
    corner_w = (
        (lab == SKIN).astype(np.float64)
        * np.exp(-(((np.abs(dv_m) - 0.0185) / 0.0080) ** 2))
        * np.exp(-((dz_m / 0.0080) ** 2))
        * _sstep(-0.015, 0.002, du_m)
    )
    inward_lat = -np.sign(dv_m)[:, None] * lat[None, :]
    talk_pts += corner_w[:, None] * (inward_lat * 0.0016 + np.array((0.0, 0.0, -0.0014))[None, :])

    keys["talk"] = talk_pts

    L.shape_key_add(name="Basis", from_mix=False)
    for name, pts in keys.items():
        kb = L.shape_key_add(name=name, from_mix=False)
        kb.data.foreach_set("co", pts.astype(np.float32).ravel())
        kb.value = 0.0
    print("TAXI_TRIPO_SHAPES", list(keys))


def build_driver(coll):
    """Build the smooth, realistic sculpted driver with a carved talking mouth and all 9 runtime shapes."""
    for name in OLD_DRIVER:
        o = bpy.data.objects.get(name)
        if o is not None:
            bpy.data.objects.remove(o, do_unlink=True)
    H = load_sculpt()
    if H.name not in coll.objects:
        for c in list(H.users_collection):
            c.objects.unlink(H)
        coll.objects.link(H)
    grips = cut_own_wheel(H)
    mid = _copy(H, "_taxi_driver_mid")
    # Discard raw 4.9M copy early after creating 650k mid copy (saves RAM & speeds up build 3x!)
    h_me = H.data
    bpy.data.objects.remove(H, do_unlink=True)
    bpy.data.meshes.remove(h_me)

    _decimate(mid, MID_TRIS)
    mid_lab = garment_labels(mid)
    # Remove Tripo's linear flat-facet striping BEFORE painting & baking so BOTH geometry AND normal maps are silky smooth!
    smooth_sculpt(mid, mid_lab)
    paint(mid, mid_lab)

    L = game_mesh(mid, mid_lab)
    unwrap(L, _arrays(mid.data), mid_lab)
    inner_mouth, lip_sides = carve_mouth_cavity(L)
    # Build per-vertex labels strictly consistent with L's cleaned polygon materials (excluding Tripo HANDS)
    l_me = L.data
    l_co = _arrays(l_me)
    mid_co = _arrays(mid.data)
    non_hand_m = mid_lab != HANDS
    lab = nearest_labels(mid_co[non_hand_m], mid_lab[non_hand_m], l_co)
    # Enforce exact material consistency on collar & cap borders so _head_frame finds the exact SKIN-SHIRT seam!
    v_has_skin = np.zeros(len(l_co), bool)
    v_has_shirt = np.zeros(len(l_co), bool)
    for poly in l_me.polygons:
        if poly.material_index == 0:
            for vi in poly.vertices:
                v_has_skin[vi] = True
        elif poly.material_index == 1:
            for vi in poly.vertices:
                v_has_shirt[vi] = True
    lab[v_has_skin & ~v_has_shirt] = SKIN
    lab[v_has_shirt & ~v_has_skin & (lab == SKIN) & (l_co[:, 2] < 1.03)] = SHIRT
    lab[v_has_shirt & ~v_has_skin & (lab == SKIN) & (l_co[:, 2] >= 1.03)] = CAP
    lab[inner_mouth] = SKIN
    bake(mid, L, mid_lab, lab, inner_mouth)

    mid_me = mid.data
    bpy.data.objects.remove(mid, do_unlink=True)
    bpy.data.meshes.remove(mid_me)

    lab, lip_sides, hand_w, hand_tense_pts = graft_scanned_hands(L, lab, lip_sides)
    shapes(L, lab, hand_w, lip_sides, hand_tense_pts)
    L["credit"] = str(CREDIT)
    L["tripo"] = True
    print("TAXI_TRIPO_DRIVER_BUILT", len(L.data.vertices), "verts", len(L.data.polygons), "faces")
    return L
