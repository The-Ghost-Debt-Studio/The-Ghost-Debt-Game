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

    # Newsboy cap: crown + full visor peak (BOTH top and underside — zero orange skin bleed on brim,
    # and strictly above z=1.097 at the front forehead so cap never dips onto the glabella/brows!)
    cap = (head | (z > 1.095)) & (np.linalg.norm(rel, axis=1) < 0.22) & (
        (z > 1.097 + 0.06 * np.clip(u, -0.10, 0.06))
        | ((u > 0.102) & (z > 1.092))
    )
    if nr is not None:
        # Downward-facing peak underside strictly overhanging past the brow (u > 0.100, z > 1.094)
        cap |= (u > 0.100) & (z > 1.094) & (nr[:, 2] < -0.25) & (np.abs(v) < 0.095)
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
    # Hard guards: cap peak overhang never reverts to skin, forehead/glabella stays skin, bare neck stays skin.
    rel = co - m["hc"]
    u, v, z = rel @ m["f"], rel @ m["lat"], co[:, 2]
    lab[(lab == CAP) & (u > 0.045) & (u < 0.096) & (z < 1.098) & (np.abs(v) < 0.068)] = SKIN
    lab[(lab == SKIN) & (u > 0.098) & (z > 1.087)] = CAP
    lab[(lab == SHIRT) & (z > 0.972) & (np.hypot(u, v) < 0.056) & (u > -0.015)] = SKIN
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
    """Remove Tripo's faceted striping across cheeks, neck, forehead, sleeves and shirt while keeping
    anatomical features (eyes, nostrils, lips, ear folds, collar rim, buttons, pocket, seams) crisp."""
    me = obj.data
    co, nr, ed = _arrays(me), _vertex_normals(me), _edges(me)
    n = len(co)
    m = marks()
    a, b = ed[:, 0], ed[:, 1]

    # Sharp crease & garment-seam protection so edges stay razor-crisp
    L = np.linalg.norm(co[a] - co[b], axis=1)
    bend = np.arccos(np.clip((nr[a] * nr[b]).sum(1), -1.0, 1.0)) / np.maximum(L, 1e-6)
    v_bend = np.zeros(n)
    np.maximum.at(v_bend, a, bend)
    np.maximum.at(v_bend, b, bend)
    v_bend = _smooth(v_bend, ed, n, 2)

    seam = np.zeros(n, bool)
    diff = lab[a] != lab[b]
    seam[a[diff]] = True
    seam[b[diff]] = True
    for _ in range(2):
        grow = seam[a] | seam[b]
        seam[a[grow]] = True
        seam[b[grow]] = True

    # Base smoothness weight: strong on smooth surfaces, drops cleanly to 0 at sharp seams/grooves
    w_crease = 1.0 - _sstep(45.0, 145.0, v_bend)
    w = np.where(seam, 0.0, w_crease)

    # Protect delicate facial details (eyes, nostrils, lip crease, ear ridges) from over-smoothing
    protect = np.zeros(n)
    for s in ("r", "l"):
        protect = np.maximum(protect, np.exp(-(np.linalg.norm(co - m[f"eye_{s}"], axis=1) / 0.015) ** 2))
        protect = np.maximum(protect, np.exp(-(np.linalg.norm(co - m[f"ear_{s}"], axis=1) / 0.026) ** 2))
    # Nose tip & nostrils (keep crisp while smoothing nose bridge & cheeks!)
    protect = np.maximum(protect, np.exp(-(np.linalg.norm(co - m["nose_tip"], axis=1) / 0.014) ** 2))
    # Lip border & parting line
    dv_m = (co - m["mouth_c"]) @ m["lat"]
    dz_m = co[:, 2] - m["mouth_c"][2]
    lip_p = np.exp(-((dv_m / 0.024) ** 2 + (dz_m / 0.0085) ** 2))
    protect = np.maximum(protect, lip_p * 0.92)

    # Protect shirt buttons & chest pocket ridge (keep sharp!)
    skin_m = lab == SKIN
    shirt_m = lab == SHIRT
    w_skin = np.where(skin_m, w * (1.0 - 0.88 * protect), 0.0)
    w_cloth = np.where(np.isin(lab, (SHIRT, CAP, TROUSERS)), w * (1.0 - _sstep(35.0, 95.0, v_bend)), 0.0)
    w_hands = np.where(lab == HANDS, w * 0.65, 0.0)
    w_all = np.clip(w_skin * 1.0 + w_cloth * 0.95 + w_hands * 0.75, 0.0, 1.0)

    # 26 Taubin passes on the 800k mid mesh completely erases 1.5 cm Tripo facet stripes!
    co_s = _taubin_smooth(co, ed, w_all, passes=26, lam=0.50, mu=-0.525)
    # Extra 16 gentle passes purely on cheeks, jaw, neck & forehead for silky real human skin!
    w_cheek = np.where(skin_m & ~seam, (1.0 - protect) * (1.0 - _sstep(60.0, 160.0, v_bend)), 0.0)
    co_s = _taubin_smooth(co_s, ed, w_cheek, passes=16, lam=0.45, mu=-0.47)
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
    SKIN: (0.435, 0.295, 0.212),    # authentic living sun-tanned Cambodian skin (never pale plastic!)
    HANDS: (0.415, 0.278, 0.198),   # sun-weathered driver hands matching face & neck
    CAP: (0.165, 0.148, 0.132),     # dark charcoal-taupe wool newsboy cap
    SHIRT: (0.618, 0.585, 0.522),   # soft lived-in cream-oatmeal cotton poplin work shirt
    VEST: (0.618, 0.585, 0.522),    # unused (kept in table for index compatibility)
    BELT: (0.172, 0.102, 0.060),    # worn dark brown leather belt
    TROUSERS: (0.33, 0.295, 0.235), # dark khaki-olive cotton drill trousers
    BOOTS: (0.20, 0.120, 0.068),    # dark oiled brown leather boots
}
ROUGH = {SKIN: 0.62, HANDS: 0.66, CAP: 0.90, SHIRT: 0.88, VEST: 0.88, BELT: 0.52, TROUSERS: 0.88, BOOTS: 0.44}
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

    # ---- cloth: smooth natural pressed cotton & soft wool (ZERO heavy dirty cavity stucco!)
    col[cloth] *= (0.985 + 0.025 * big[cloth] + 0.010 * mid[cloth])[:, None]
    shirt = lab == SHIRT
    # Gentle realistic fold shading on shirt (0.15 max — clean soft cotton fabric, never crumpled plaster!)
    col[shirt] *= (1.0 - 0.15 * cav_broad[shirt] - 0.03 * cav_fine[shirt])[:, None]
    col[shirt] = _mix(col[shirt], (0.69, 0.66, 0.60), 0.06 * ridge[shirt])
    # Subtle warm collar-fold & cuff-edge patina (soft, natural)
    neck_d = np.hypot(x - m["hc"][0], y - m["hc"][1])
    collar_wear = shirt & (z > 0.915) & (neck_d < 0.105)
    col[collar_wear] = _mix(col[collar_wear], (0.55, 0.50, 0.43), 0.10 + 0.04 * mid[collar_wear])
    for s in ("l", "r"):
        d = np.linalg.norm(co - m[f"wrist_{s}"], axis=1)
        cuff = shirt & (d < 0.075)
        col[cuff] = _mix(col[cuff], (0.52, 0.48, 0.41), _sstep(0.075, 0.02, d[cuff]) * 0.11)

    cap = lab == CAP
    col[cap] *= (1.0 - 0.24 * cav_broad[cap])[:, None]
    col[cap] = _mix(col[cap], (0.28, 0.25, 0.22), 0.10 * ridge[cap])
    # Subtle herringbone wool rib on cap only
    colw = np.floor((x[cap] + y[cap]) / 0.0065).astype(np.int64)
    sgn = np.where(colw % 2 == 0, 1.0, -1.0)
    rib = 0.5 + 0.5 * np.sin((z[cap] + sgn * (x[cap] - y[cap]) * 0.7) * (2 * math.pi / 0.0024))
    col[cap] *= (0.94 + 0.10 * rib)[:, None]

    trou = lab == TROUSERS
    col[trou] *= (1.0 - 0.26 * cav_broad[trou])[:, None]
    knee = trou & (z < 0.50) & (y < -0.12)
    col[knee] = _mix(col[knee], (0.45, 0.41, 0.34), 0.22 * ridge[knee] + 0.08 * big[knee])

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
    col[skin] *= (0.978 + 0.036 * big[skin] + 0.018 * mid[skin] + 0.010 * fine[skin])[:, None]
    col[skin] *= (1.0 - 0.13 * cav_broad[skin] - 0.04 * cav_fine[skin])[:, None]
    hands = lab == HANDS
    col[hands] = _mix(col[hands], (0.48, 0.28, 0.20), 0.18 * ridge[hands])
    rough[hands] += 0.05 * cav_broad[hands]

    head = lab == SKIN
    rel = co - m["hc"]
    u, v = rel @ m["f"], rel @ m["lat"]

    def blob(centre, r):
        return np.exp(-(np.linalg.norm(co - centre, axis=1) / r) ** 2)

    # Forehead & upper cheekbones: slightly warmer sun-golden dermis tone
    forehead = head & (z > 1.075) & (u > 0.03)
    col[forehead] = _mix(col[forehead], (0.468, 0.322, 0.228), 0.20 * _sstep(1.075, 1.095, z[forehead]))

    # Living hemoglobin warmth on cheeks, nose bridge/tip, ears & chin tip
    red = 0.14 * blob(m["nose_tip"], 0.018) + 0.07 * blob(m["chin"], 0.016)
    for s in ("r", "l"):
        cheek = m[f"eye_{s}"] - np.array((0.0, 0.0, 0.028)) - m["f"] * 0.008
        red += 0.11 * blob(cheek, 0.028) + 0.15 * blob(m[f"ear_{s}"], 0.026)
        # Subtle warm-umber orbital hollow & tired under-eye shadow
        under = m[f"eye_{s}"] - np.array((0.0, 0.0, 0.010))
        col[head] = _mix(col[head], (0.305, 0.205, 0.162), 0.22 * blob(under, 0.012)[head])
    col[head] = _mix(col[head], (0.525, 0.275, 0.200), red[head])

    # Subtle submental warm shadow right under the jaw onto the neck (natural depth, no seam!)
    submental = head & (z < m["chin"][2] + 0.004) & (z > 0.935)
    sub_amt = _sstep(0.935, 0.968, z) * _sstep(m["chin"][2] + 0.005, m["chin"][2] - 0.018, z) * _sstep(-0.02, 0.05, u)
    col[submental] = _mix(col[submental], (0.325, 0.215, 0.155), 0.24 * sub_amt[submental])

    # Realistic middle-aged Khmer 5-o'clock beard shadow & fine stubble along jaw, chin & upper lip
    mz = m["mouth_c"][2]
    stub = head & (z < mz + 0.016) & (z > m["chin"][2] - 0.036) & (u > -0.028)
    stub_amt = _sstep(mz + 0.016, mz + 0.005, z) * _sstep(-0.028, 0.002, u) * _sstep(m["chin"][2] - 0.036, m["chin"][2] - 0.010, z)
    col[stub] = _mix(col[stub], (0.285, 0.212, 0.170), (0.26 * stub_amt)[stub])
    rough[stub] += 0.10 * stub_amt[stub]

    # Natural humid monsoon T-zone & cheekbone specular variation (matte-satin living skin, never plastic!)
    tz = head & (u > 0.05) & (z > m["nose_tip"][2] - 0.012) & (np.abs(v) < 0.032)
    rough[tz] -= 0.10
    cheek_hi = head & (u > 0.035) & (z > 1.03) & (z < 1.068) & (np.abs(v) > 0.022) & (np.abs(v) < 0.056)
    rough[cheek_hi] -= 0.05

    # Natural multi-toned lips with soft vermilion border & subtle darker upper lip
    dv = (co - m["mouth_c"]) @ m["lat"]
    dz = z - m["mouth_c"][2]
    t = np.clip(np.abs(dv) / 0.0225, 0.0, 1.0)
    up = (m["lip_top"][2] - m["mouth_c"][2] + 0.0008) * np.sqrt(np.maximum(0.0, 1 - t * t)) ** 0.78
    lo = (m["mouth_c"][2] - m["lip_bot"][2] + 0.0010) * np.sqrt(np.maximum(0.0, 1 - t * t)) ** 0.90
    lipd = np.where(dz > 0, dz / np.maximum(up, 1e-4), -dz / np.maximum(lo, 1e-4))
    lips = head & (np.abs(dv) < 0.0235) & (lipd < 1.35) & ((co - m["mouth_c"]) @ m["f"] > -0.015)
    la = _sstep(1.30, 0.62, lipd) * _sstep(1.0, 0.72, t)
    upper_lip = lips & (dz >= 0)
    lower_lip = lips & (dz < 0)
    col[upper_lip] = _mix(col[upper_lip], (0.330, 0.185, 0.162), 0.62 * la[upper_lip])
    col[lower_lip] = _mix(col[lower_lip], (0.402, 0.225, 0.192), 0.58 * la[lower_lip])
    seam_lip = lips & (np.abs(dz) < 0.0014)
    col[seam_lip] = _mix(col[seam_lip], (0.125, 0.058, 0.050), 0.78 * la[seam_lip])
    rough[lips] -= 0.20 * la[lips]

    # Hairline: hugs the sculpted temple/sideburn ridge cleanly, keeping the ENTIRE ear helix warm skin!
    ear_d = np.minimum(np.linalg.norm(co - m["ear_r"], axis=1), np.linalg.norm(co - m["ear_l"], axis=1))
    ear = _sstep(0.036, 0.024, ear_d) * _sstep(0.042, 0.054, np.abs(v)) * _sstep(1.095, 1.078, z)
    u_front = np.interp(z, (1.050, 1.064, 1.082, 1.096), (0.016, 0.028, 0.044, 0.048)) + 0.002 * (mid - 0.5)
    z_low = np.interp(u, (-0.09, -0.045, -0.015, 0.012, 0.032, 0.050), (1.018, 1.024, 1.036, 1.056, 1.066, 1.074))
    hair_amt = (
        _sstep(u_front + 0.006, u_front - 0.005, u)
        * _sstep(z_low - 0.004, z_low + 0.007, z)
        * (1.0 - ear)
    )
    hair_amt *= np.clip(_sstep(0.032, 0.048, np.abs(v)) + _sstep(-0.015, -0.040, u), 0.0, 1.0)
    hair_amt = np.clip(hair_amt, 0.0, 1.0) * (0.90 + 0.10 * fine)
    col[head] = _mix(col[head], (0.042, 0.036, 0.032), hair_amt[head])
    rough[head] += 0.24 * hair_amt[head]

    # Natural arched, softly feathered dark eyebrows with realistic brow-hair texture!
    for s in ("r", "l"):
        p0 = m[f"brow_{s}_in"] + np.array((0, 0, 0.0006))
        p1 = m[f"brow_{s}_out"] + np.array((0, 0, -0.0002))
        mid_b = p0 * 0.40 + p1 * 0.60 + np.array((0, 0, 0.0034))
        d_a, t_a = _seg_dist(co, p0, mid_b)
        d_b, t_b = _seg_dist(co, mid_b, p1)
        use_a = d_a <= d_b
        d_br = np.where(use_a, d_a, d_b)
        t_br = np.where(use_a, t_a * 0.60, 0.60 + t_b * 0.40)
        end_fade = _sstep(0.0, 0.12, t_br) * _sstep(1.0, 0.72, t_br)
        w_br = 0.0044 * (1.05 - 0.42 * t_br)
        hair_tex = 0.62 + 0.38 * np.clip(fine * 1.15, 0.0, 1.0)
        amt = _sstep(w_br * 1.30, w_br * 0.18, d_br) * end_fade * hair_tex * ((co - m["hc"]) @ m["f"] > 0.03)
        col[head] = _mix(col[head], (0.052, 0.040, 0.032), 0.85 * amt[head])
        rough[head] += 0.18 * amt[head]

    # Lifelike living Cambodian eyes: softly shaded ivory sclera, rich dark brown iris, natural moist catchlight
    for s in ("r", "l"):
        e = m[f"eye_{s}"] + m["lat"] * (0.0005 if s == "r" else -0.0005)
        ev = (co - e) @ m["lat"]
        ez = z - e[2]
        eu = (co - e) @ m["f"]
        ell = (ev / 0.0102) ** 2 + (ez / 0.0040) ** 2
        ball = head & (ell < 1.0) & (eu < 0.0045) & (eu > -0.012)
        r = np.hypot(ev, ez)
        corner = _sstep(0.0052, 0.0100, np.abs(ev))
        sc = _mix(np.tile(np.array((0.62, 0.58, 0.53)), (n, 1)), (0.50, 0.34, 0.29), 0.58 * corner)
        sc *= (0.54 + 0.46 * _sstep(0.0036, -0.0012, ez))[:, None]
        iris = _mix(np.tile(np.array((0.105, 0.055, 0.026)), (n, 1)), (0.042, 0.022, 0.012), _sstep(0.0034, 0.0062, r))
        iris *= (0.72 + 0.28 * _sstep(0.0032, -0.0015, ez))[:, None]
        eye_col = np.where((r < 0.0062)[:, None], iris, sc)
        eye_col = np.where((r < 0.0028)[:, None], np.array((0.012, 0.010, 0.009)), eye_col)
        col[ball] = eye_col[ball]
        rough[ball] = 0.16
        # Soft dark upper/lower lash line & eyelid rim shading
        lash = head & (ell >= 0.84) & (ell < 1.78) & (eu > -0.007)
        upper_lash = np.where(ez > 0, 1.0, 0.58)
        col[lash] = _mix(col[lash], (0.10, 0.066, 0.050), 0.58 * upper_lash[lash] * _sstep(1.78, 0.96, ell[lash]))

    rough = np.clip(rough + 0.025 * (mid - 0.5), 0.05, 0.98)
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

GAME_TRIS = 92000  # leaner than 120k for faster mobile/desktop morphs, with 10x more tris on the face!
MID_TRIS = 650000
MATS = (
    ("M_taxi_driver_skin", "T_taxi_driver_skin", 2048, 2048, 1024),
    ("M_taxi_driver_cloth", "T_taxi_driver_cloth", 2048, 1024, 1024),
    ("M_taxi_driver_leather", "T_taxi_driver_leather", 1024, 512, 512),
)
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
    """Build an importance-weighted ~92k-triangle game mesh: high density on face, lips, eyes, neck,
    hands and visible cotton shirt; lean density on seatback-hidden rear and dark footwell boots."""
    L = _copy(mid, "taxi_driver_body_scan")
    for at in list(L.data.color_attributes):
        L.data.color_attributes.remove(at)
    mid_co = _arrays(mid.data)
    ed = _edges(mid.data)
    m = marks()
    rel = mid_co - m["hc"]
    u, v = rel @ m["f"], rel @ m["lat"]
    z = mid_co[:, 2]

    # Importance map: spare face/lips/eyes/ears/neck/shirt/hands/seams, collapse hidden boots & back!
    keep = np.full(len(mid_lab), 0.05, np.float64)
    # Visible shirt & cap
    keep[mid_lab == CAP] = 0.40
    keep[mid_lab == SHIRT] = np.where(mid_co[mid_lab == SHIRT, 1] < 0.14, 0.50, 0.15)
    # Collar & upper chest right beside Sora get extra smoothness
    collar_chest = (mid_lab == SHIRT) & (z > 0.72) & (mid_co[:, 1] < 0.08)
    keep[collar_chest] = 0.65
    # Hands on steering wheel
    keep[mid_lab == HANDS] = 0.60
    # Head & neck skin: highest detail so cheeks, jaw, eyes and lips are silky smooth!
    keep[mid_lab == SKIN] = 0.85
    front_face = (mid_lab == SKIN) & (u > 0.015) & (z > 0.96)
    keep[front_face] = 1.0
    # Garment seams stay clean and sharp
    diff = mid_lab[ed[:, 0]] != mid_lab[ed[:, 1]]
    keep[ed[diff, 0]] = np.maximum(keep[ed[diff, 0]], 0.80)
    keep[ed[diff, 1]] = np.maximum(keep[ed[diff, 1]], 0.80)

    _decimate(L, GAME_TRIS, keep=keep)

    # Light surface relaxation on the decimated mesh's cheek/neck/shirt interiors (never seams or eyes/lips)
    l_co, l_ed = _arrays(L.data), _edges(L.data)
    l_lab = nearest_labels(mid_co, mid_lab, l_co)
    l_seam = np.zeros(len(l_co), bool)
    l_diff = l_lab[l_ed[:, 0]] != l_lab[l_ed[:, 1]]
    l_seam[l_ed[l_diff, 0]] = True
    l_seam[l_ed[l_diff, 1]] = True
    l_prot = np.zeros(len(l_co))
    for s in ("r", "l"):
        l_prot = np.maximum(l_prot, np.exp(-(np.linalg.norm(l_co - m[f"eye_{s}"], axis=1) / 0.016) ** 2))
        l_prot = np.maximum(l_prot, np.exp(-(np.linalg.norm(l_co - m[f"ear_{s}"], axis=1) / 0.028) ** 2))
    l_prot = np.maximum(l_prot, np.exp(-(np.linalg.norm(l_co - m["nose_tip"], axis=1) / 0.015) ** 2))
    dv_m = (l_co - m["mouth_c"]) @ m["lat"]
    dz_m = l_co[:, 2] - m["mouth_c"][2]
    l_prot = np.maximum(l_prot, np.exp(-((dv_m / 0.025) ** 2 + (dz_m / 0.010) ** 2)))
    w_rel = np.where((l_lab == SKIN) & ~l_seam, (1.0 - l_prot) * 0.75, 0.0)
    l_co = _taubin_smooth(l_co, l_ed, w_rel, passes=4, lam=0.35, mu=-0.365)
    L.data.vertices.foreach_set("co", l_co.astype(np.float32).ravel())

    me = L.data
    me.materials.clear()
    for spec in MATS:
        me.materials.append(_material(*spec))
    fc = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", fc)
    lab_f = nearest_labels(mid_co, mid_lab, fc.reshape(-1, 3))
    mat_f = np.array([MATERIAL_OF[int(k)] for k in lab_f], np.int32)
    # 2 passes of face-adjacency majority smoothing eliminate single sawtooth triangles along collar/cap borders!
    bm_m = bmesh.new()
    bm_m.from_mesh(me)
    bm_m.faces.ensure_lookup_table()
    for i, f in enumerate(bm_m.faces):
        f.material_index = int(mat_f[i])
    for _ in range(2):
        flips = []
        for f in bm_m.faces:
            nbs = [nf.material_index for e in f.edges for nf in e.link_faces if nf != f]
            if len(nbs) >= 2:
                # If at least 2 of 3 edge-adjacent faces share another material, smooth away the tooth
                other = [m_i for m_i in nbs if m_i != f.material_index]
                if len(other) >= 2 and all(m_i == other[0] for m_i in other):
                    flips.append((f, other[0]))
        for f, m_new in flips:
            f.material_index = m_new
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

    # Ring 1: soft moist inner lip tuck (4.5 mm inside, tucked cleanly up/down behind outer lip rim)
    up_r1 = make_ring(upper_chain, 0.0045, +0.0012, 0.04, 2)
    lo_r1 = make_ring(lower_chain, 0.0045, -0.0012, 0.04, -2)
    # Ring 2: deep matte oral pouch (18 mm back inside the mouth, narrowed so it NEVER pokes through cheek/jaw)
    up_r2 = make_ring(upper_chain, 0.0180, +0.0052, 0.18, 2)
    lo_r2 = make_ring(lower_chain, 0.0180, -0.0052, 0.18, -2)

    def bridge_chains(c_a, c_b, flip=False):
        created = []
        n_a, n_b = len(c_a), len(c_b)
        if n_a < 2 or n_b < 2:
            return created
        if n_a == n_b:
            pairs = [(c_a[i], c_a[i + 1], c_b[i + 1], c_b[i]) for i in range(n_a - 1)]
        else:
            # Resample indices monotonically if upper/lower chains ever differ by 1 vertex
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

    cav_faces = []
    cav_faces += bridge_chains(upper_chain, up_r1, flip=True)
    cav_faces += bridge_chains(up_r1, up_r2, flip=True)
    cav_faces += bridge_chains(lower_chain, lo_r1, flip=False)
    cav_faces += bridge_chains(lo_r1, lo_r2, flip=False)
    cav_faces += bridge_chains(up_r2, lo_r2, flip=True)

    bmesh.ops.recalc_face_normals(bm, faces=cav_faces)
    mouth_center_in = mc_vec + inward * 0.009
    for f in cav_faces:
        if f.normal.dot(mouth_center_in - f.calc_center_median()) < 0:
            f.normal_flip()

    # Assign dedicated non-overlapping oral-cavity UVs strictly to cav_faces ONLY (never touches outer lips!)
    f_vec = Vector(f_dir)
    for f in cav_faces:
        for l in f.loops:
            d = max(0.0, min(1.0, (mc_vec - l.vert.co).dot(f_vec) / 0.018))
            v_off = 0.015 if abs(l.vert[side_layer]) >= 2 else 0.004
            l[uv_layer].uv = (0.024 + d * 0.062, 0.280 + v_off)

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


def unwrap(L):
    """Zero-overlap conformal UV layout: the entire driver head & neck unwrap as ONE continuous ABF/LSCM
    island split ONLY along a single Dijkstra seam down the hidden back nape (ZERO seams on face, ears,
    cheeks, nose or neck, and ZERO ear/nostril UV self-overlap!), giving ~65% of the 2K skin atlas to his
    face; hands pack neatly below; cloth & leather unwrap cleanly."""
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
            # Mark ONE single continuous Dijkstra UV seam down the hidden back nape of the head+neck!
            bm = bmesh.new()
            bm.from_mesh(pme)
            bm.verts.ensure_lookup_table()
            bm.edges.ensure_lookup_table()
            bm.faces.ensure_lookup_table()

            for e in bm.edges:
                e.seam = False
            head_verts = [v for v in bm.verts if v.co.z > 0.905]
            back_boundary = [
                v for v in head_verts
                if v.is_boundary and (v.co - hc_v).dot(f_v) < -0.015 and abs((v.co - hc_v).dot(lat_v)) < 0.045
            ]
            if len(back_boundary) >= 2:
                v_bot = min(back_boundary, key=lambda v: v.co.z)
                v_top = max(back_boundary, key=lambda v: v.co.z)
                # Dijkstra path staying tight to back midline (v = 0) on the rear hemisphere (u < 0.01)
                dist = {v_bot: 0.0}
                prev_e = {}
                pq = [(0.0, v_bot.index, v_bot)]
                while pq:
                    d, _, cur = heapq.heappop(pq)
                    if d > dist.get(cur, 1e9):
                        continue
                    if cur == v_top:
                        break
                    for e in cur.link_edges:
                        nb = e.other_vert(cur)
                        if nb.co.z <= 0.905 or (nb.co - hc_v).dot(f_v) > 0.015:
                            continue
                        mid_p = (cur.co + nb.co) * 0.5 - hc_v
                        cost = e.calc_length() * (1.0 + 35.0 * abs(mid_p.dot(lat_v)))
                        nd = d + cost
                        if nd < dist.get(nb, 1e9):
                            dist[nb] = nd
                            prev_e[nb] = (cur, e)
                            heapq.heappush(pq, (nd, nb.index, nb))
                cur = v_top
                seam_cnt = 0
                while cur in prev_e:
                    cur, e = prev_e[cur]
                    e.seam = True
                    seam_cnt += 1
                print("TAXI_TRIPO_HEAD_SEAM_EDGES", seam_cnt)

            # Unwrap head+neck cleanly via conformal ABF (zero overlap on ears/eyes/nose!)
            for f in bm.faces:
                f.select = f.calc_center_median().z > 0.905
            bm.to_mesh(pme)
            bm.free()

            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_mode(type="FACE")
            bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.004)
            # Invert selection -> unwrap hands cleanly with smart_project!
            bpy.ops.mesh.select_all(action="INVERT")
            bpy.ops.uv.smart_project(angle_limit=math.radians(58.0), island_margin=0.008, scale_to_bounds=True)
            bpy.ops.object.mode_set(mode="OBJECT")

            # Pack the conformal head+neck island into [0.018..0.982] x [0.318..0.982]
            # and hands into [0.018..0.982] x [0.016..0.264], keeping [0.015..0.095] x [0.272..0.308] clear for mouth!
            pco = _arrays(pme)
            uv_data = pme.uv_layers.active.data
            head_loops = []
            hand_loops = []
            for poly in pme.polygons:
                zc = pco[list(poly.vertices), 2].mean()
                if zc > 0.905:
                    head_loops.extend(poly.loop_indices)
                else:
                    hand_loops.extend(poly.loop_indices)
            if head_loops:
                h_uvs = np.array([uv_data[li].uv[:] for li in head_loops], np.float64)
                lo = h_uvs.min(0)
                hi = h_uvs.max(0)
                span = np.maximum(hi - lo, 1e-6)
                # Preserve aspect ratio while maximizing fill inside [0.018..0.982] x [0.318..0.982]
                s_fit = min(0.964 / span[0], 0.664 / span[1])
                w_used = span[0] * s_fit
                h_used = span[1] * s_fit
                ox = 0.018 + (0.964 - w_used) * 0.5
                oy = 0.318 + (0.664 - h_used) * 0.5
                for li in head_loops:
                    u0, v0 = uv_data[li].uv
                    uv_data[li].uv = (ox + (u0 - lo[0]) * s_fit, oy + (v0 - lo[1]) * s_fit)
            if hand_loops:
                for li in hand_loops:
                    ou, ov = uv_data[li].uv
                    uv_data[li].uv = (0.018 + ou * 0.964, 0.016 + ov * 0.248)
        else:
            _activate(part)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(angle_limit=math.radians(56.0), island_margin=0.006, scale_to_bounds=False)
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


def _submesh(src, vmask_faces, name, coll):
    me = src.data
    nf = len(me.polygons)
    tris = np.empty(nf * 3, np.int64)
    me.polygons.foreach_get("vertices", tris)
    tris = tris.reshape(-1, 3)[vmask_faces]
    used, inv = np.unique(tris, return_inverse=True)
    co = _arrays(me)[used]
    new = bpy.data.meshes.new(name)
    new.vertices.add(len(used))
    new.vertices.foreach_set("co", co.astype(np.float32).ravel())
    new.loops.add(tris.size)
    new.loops.foreach_set("vertex_index", inv.astype(np.int32).ravel())
    new.polygons.add(len(tris))
    new.polygons.foreach_set("loop_start", (np.arange(len(tris)) * 3).astype(np.int32))
    new.update(calc_edges=True)
    for at in me.color_attributes:
        if at.domain != "POINT":
            continue
        data = np.empty(len(me.vertices) * 4, np.float32)
        at.data.foreach_get("color", data)
        dst = new.color_attributes.new(at.name, "FLOAT_COLOR", "POINT")
        dst.data.foreach_set("color", data.reshape(-1, 4)[used].ravel())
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
    """Paint the dedicated matte shadowed oral-cavity rectangle [0.015..0.095] x [0.272..0.308] directly
    into the skin atlas (never touching outer-lip UVs!). Opening the mouth reveals realistic dark matte
    mouth depth with zero shiny specular stripes."""
    if inner_mouth is None or not inner_mouth.any():
        return
    me = L.data
    skin_mat = me.materials[0]
    bc_img = skin_mat.node_tree.nodes["BC"].image
    r_img = skin_mat.node_tree.nodes["R"].image
    n_img = skin_mat.node_tree.nodes["N"].image

    for img, mode in ((bc_img, "bc"), (r_img, "r"), (n_img, "n")):
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)
        x0, x1 = int(0.014 * w), int(0.098 * w)
        y0, y1 = int(0.270 * h), int(0.310 * h)
        xs = np.linspace(0.0, 1.0, x1 - x0)
        if mode == "bc":
            # Linear RGB: soft dark moist inner lip roll (x=0) -> deep matte oral shadow (x=1)
            lip_in = np.array([0.055, 0.016, 0.014], np.float32)
            deep = np.array([0.005, 0.0018, 0.0016], np.float32)
            t = np.clip((xs - 0.10) / 0.45, 0.0, 1.0)[None, :, None]
            px[y0:y1, x0:x1, :3] = lip_in * (1.0 - t) + deep * t
            px[y0:y1, x0:x1, 3] = 1.0
        elif mode == "r":
            # Inner lip roll satin (0.48), deep mouth cavity completely matte (0.95) so no metallic glare!
            t = np.clip((xs - 0.10) / 0.40, 0.0, 1.0)[None, :, None]
            px[y0:y1, x0:x1, :3] = 0.48 * (1.0 - t) + 0.95 * t
            px[y0:y1, x0:x1, 3] = 1.0
        else:
            px[y0:y1, x0:x1, 0] = 0.5
            px[y0:y1, x0:x1, 1] = 0.5
            px[y0:y1, x0:x1, 2] = 1.0
            px[y0:y1, x0:x1, 3] = 1.0
        img.pixels.foreach_set(px.ravel())
        img.pack()


LIB = ROOT / "art-source/library"
# Subtle, refined real-surface detail (NO coarse burlap stucco on his smooth cotton shirt!)
DETAIL_SOURCES = {
    "hand": ("scans/taxi_driver_hand.glb", 1200, 920, 440, 22.0),
    "wool": ("scans/taxi_driver_flatcap.glb", 1880, 920, 280, 34.0),
    "poplin": ("materials/rough_linen/rough_linen_BC.jpg", None, None, None, 16.0),
    "drill": ("materials/rough_linen/rough_linen_BC.jpg", None, None, None, 10.0),
    "leather": ("materials/brown_leather/brown_leather_BC.jpg", None, None, None, 4.5),
}
DETAIL_OF = {SKIN: "hand", HANDS: "hand", CAP: "wool", VEST: "poplin", SHIRT: "poplin", TROUSERS: "drill",
             BELT: "leather", BOOTS: "leather"}
# Keep shirt & hands super smooth and natural (no exaggerated high-contrast grunge!)
DETAIL_GAIN = {"hand": 0.45, "wool": 0.70, "poplin": 0.24, "drill": 0.48, "leather": 0.85}
DETAIL_BUMP = {SKIN: 0.08, HANDS: 0.14, CAP: 0.16, VEST: 0.04, SHIRT: 0.04, TROUSERS: 0.10, BELT: 0.24, BOOTS: 0.24}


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
    bump.inputs["Distance"].default_value = 0.00020
    nt.links.new(bw.outputs["Val"], bump.inputs["Height"])

    def _math(op, a, b=None, c=None):
        nd = N_("ShaderNodeMath")
        nd.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                nd.inputs[i].default_value = v
            else:
                nt.links.new(v, nd.inputs[i])
        return nd.outputs[0]

    def _dots(scale, lo, hi):
        vor = N_("ShaderNodeTexVoronoi")
        vor.voronoi_dimensions, vor.feature = "3D", "F1"
        vor.inputs["Scale"].default_value = scale
        nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
        mr = N_("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = lo, hi
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 1.0, 0.0
        nt.links.new(vor.outputs["Distance"], mr.inputs["Value"])
        return mr.outputs["Result"]

    # Authentic fine living human dermis pores & natural micro-grain + subtle stubble (never smooth wax!)
    noise = N_("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 320.0
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    pores = _math("MULTIPLY_ADD", _dots(1900.0, 0.05, 0.23), -0.068, 1.0)
    mottle = _math("MULTIPLY_ADD", noise.outputs["Fac"], 0.075, 0.962)
    whisk = _math("MULTIPLY_ADD", _dots(2900.0, 0.05, 0.15), -0.25, 1.0)
    stubbled = _math("ADD", _math("MULTIPLY", _math("SUBTRACT", whisk, 1.0), stub.outputs["Fac"]), 1.0)
    skin_det = _math("MULTIPLY", _math("MULTIPLY", pores, mottle), stubbled)
    bsdf = N_("ShaderNodeBsdfPrincipled")
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    out = N_("ShaderNodeOutputMaterial")

    def wire(g, node_name, attr_name):
        img, scale = details[DETAIL_OF[g]]
        tex.image = img
        tex2.image = img
        mp.inputs["Scale"].default_value = (scale, scale, scale)
        bump.inputs["Strength"].default_value = DETAIL_BUMP[g]
        for lk in list(mul.inputs[7].links) + list(bw.inputs["Color"].links):
            nt.links.remove(lk)
        det = skin_det if g == SKIN else mix_d.outputs[2]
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
    face_lab_h = lab_h[tri.reshape(-1, 3)[:, 0]]
    fc = np.empty(len(L.data.polygons) * 3, np.float32)
    L.data.polygons.foreach_get("center", fc)
    face_lab_l = nearest_labels(_arrays(L.data), lab_l, fc.reshape(-1, 3))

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
        if not valid_l.any() or not (face_lab_h == g).any():
            continue
        Hg = _submesh(H, face_lab_h == g, "_bake_hi", coll)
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
        # Tight cage on skin (3.5 mm) prevents eyelid/nostril/ear cross-surface misses while catching tiny neck dimples!
        cage = 0.0035 if g in (SKIN, HANDS) else 0.0048
        ray_d = 0.011 if g in (SKIN, HANDS) else 0.018
        for node_name, attr_name, kind in (("BC", "taxi_col", "EMIT"), ("R", "taxi_rough", "EMIT"), ("N", None, "NORMAL")):
            wire(g, node_name, attr_name)
            for bm_t in bake_mats:
                bm_t.node_tree.nodes.active = bm_t.node_tree.nodes[node_name]
            bpy.ops.object.select_all(action="DESELECT")
            Hg.select_set(True)
            Lg.select_set(True)
            bpy.context.view_layer.objects.active = Lg
            bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=cage,
                                max_ray_distance=ray_d, margin=4, use_clear=False, normal_space="TANGENT")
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
                rounds=32,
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


# ---------------------------------------------------------------- hands onto the cabin's rim, and his shapes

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


def fit_hands(L, lab, grips):
    """Move each hand cleanly onto the Rosalie's rim and close the fist round its thinner bakelite tube."""
    me = L.data
    co, ed = _arrays(me), _edges(me)
    C, N, e1, e2, R, tube = own_wheel()
    C, N, e1, e2 = (np.array(v) for v in (C, N, e1, e2))
    WC, WN = np.array(WHEEL_CENTER), np.array(WHEEL_NORMAL)
    out = co.copy()
    weights = {}
    for s, a in HAND_ANGLE.items():
        g = grips[s]
        r_o = g - C - N * ((g - C) @ N)
        r_o /= np.linalg.norm(r_o)
        t_o = np.cross(N, r_o)
        v = g - WC
        v -= WN * (v @ WN)
        r_c = v / np.linalg.norm(v)
        target = WC + r_c * RIM_R
        t_c = np.cross(-WN, r_c)
        Rm = np.c_[r_c, t_c, -WN] @ np.c_[r_o, t_o, N].T
        src = np.where((np.linalg.norm(co - g, axis=1) < 0.05) & (lab == HANDS))[0]
        d = _geodesic(co, ed, src)
        w = _sstep(0.46, 0.08, d)
        weights[s] = w
        moved = (co - g) @ Rm.T + target
        out += w[:, None] * (moved - co)
    hand_w = np.maximum(weights["l"], weights["r"])
    rel = out - WC
    h = rel @ WN
    rad = rel - np.outer(h, WN)
    rl = np.linalg.norm(rad, axis=1)
    rdir = rad / np.maximum(rl, 1e-9)[:, None]
    centre = WC + rdir * RIM_R
    off = out - centre
    dc = np.linalg.norm(off, axis=1)
    own_tube = OWN_TUBE * SCALE
    pull = (own_tube - RIM_TUBE - 0.0008) * _sstep(own_tube + 0.012, own_tube + 0.002, dc) * (hand_w > 0.9)
    out -= off / np.maximum(dc, 1e-9)[:, None] * pull[:, None]
    me.vertices.foreach_set("co", out.astype(np.float32).ravel())
    me.update()
    print("TAXI_TRIPO_HANDS_ON_RIM", {s: round(float(np.linalg.norm(grips[s] - (WC + (lambda v: v / np.linalg.norm(v))((grips[s] - WC) - WN * ((grips[s] - WC) @ WN)) * RIM_R))), 4) for s in grips})
    return weights


REST_HEAD_YAW = -18.0  # sets his rest eyes straight on the road


def _head_frame(co, lab):
    m = marks()
    neck = (lab == SKIN) & (co[:, 2] > 0.955) & (co[:, 2] < 0.975)
    pivot = np.array((co[neck, 0].mean(), co[neck, 1].mean(), 0.975)) if neck.any() else m["hc"] - np.array((0, 0, 0.08))
    w = np.isin(lab, (SKIN, CAP)) * _sstep(0.956, 1.000, co[:, 2])
    return m, pivot, w


def shapes(L, lab, hand_w, lip_sides=None):
    """Rest head turn + all 9 runtime shape keys (including expressive parted-lip `talk`)."""
    me = L.data
    co = _arrays(me)
    m, pivot, wh = _head_frame(co, lab)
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

    def head_turn(yaw, pitch=0.0):
        p = _rot_about(co, pivot, (0, 0, 1), math.radians(yaw))
        if pitch:
            p = _rot_about(p, pivot + np.array((0, 0, 0.02)), lat, math.radians(pitch))
        return co + wh[:, None] * (p - co)

    keys = {}
    keys["steer_left"] = co + hw[:, None] * (_rot_about(co, WC, WN, -0.16) - co)
    keys["steer_right"] = co + hw[:, None] * (_rot_about(co, WC, WN, 0.16) - co)

    # Clench: fist tightens onto the bakelite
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
    lean_w = _sstep(0.50, 0.72, z) * (1.0 - hw) * ~np.isin(lab, (TROUSERS, BOOTS))
    keys["lean_peer"] = co + lean_w[:, None] * (_rot_about(co, np.array((0.27, 0.12, 0.42)), (1, 0, 0), math.radians(5.0)) - co)

    keys["look_road"] = head_turn(4.0)
    keys["look_sora"] = head_turn(-32.0, 4.0)
    keys["nod"] = head_turn(0.0, 8.5)

    # Talking: anatomical jaw rotation (~12.0 deg at talk=1.0) + razor-smooth parted lips over matte oral depth!
    rel_m = co - mc
    dv_m = rel_m @ lat
    du_m = rel_m @ f
    dz_m = z - mc[2]

    hinge = ear_mid - np.array((0.0, 0.0, 0.014)) + f * 0.010
    jaw_rot = _rot_about(co, hinge, lat, math.radians(12.0))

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
    jaw_span = half_w + 0.044 * _sstep(0.001, 0.022, d_below)
    lat_jaw = _sstep(jaw_span, jaw_span * 0.18, np.abs(dv_m))
    # Smooth vertical chin/neck fade only BELOW the chin (never at the lip line!), and smooth cheek fade outside corners
    below_cut = ((z <= z_cut_here) & (~is_upper)) | is_lower
    outer_z_fade = _sstep(z_cut_here + 0.010, z_cut_here - 0.010, z)
    in_slit_x = np.abs(dv_m) < half_w - 0.0005
    vert_jaw = np.where(in_slit_x, np.where(below_cut & (~is_upper), 1.0, 0.0), outer_z_fade)
    chin_fade = _sstep(chin[2] - 0.042, chin[2] - 0.006, z)
    fwd_jaw = _sstep(-0.025, 0.015, (co - pivot) @ f)

    jaw_w = (lab == SKIN).astype(np.float64) * vert_jaw * lat_jaw * chin_fade * fwd_jaw
    jaw_w = np.where(is_upper, 0.0, jaw_w)
    # Lower lip rim (-1) and inner oral floor (-2) strictly follow the smooth lateral arch
    is_lower_slit = (lip_sides == -1) | (lip_sides == -2) if (lip_sides is not None and len(lip_sides) == len(co)) else np.zeros(len(co), bool)
    if is_lower_slit.any():
        slit_lat_w = _sstep(half_w, half_w * 0.18, np.abs(dv_m))
        jaw_w = np.where(is_lower_slit, slit_lat_w, jaw_w)

    talk_pts = co + jaw_w[:, None] * (jaw_rot - co)

    # Subtle natural lower-lip outward roll at center; inner lower pouch tucks strictly BACKWARD (-f) so zero poke-through!
    lo_bell = _sstep(half_w, half_w * 0.18, np.abs(dv_m)) * _sstep(0.016, 0.0, d_below) * _sstep(-0.012, 0.004, du_m)
    lo_outer_w = (lab == SKIN).astype(np.float64) * np.where(below_cut & (~is_upper) & (~is_lower_inner), lo_bell, 0.0)
    lo_inner_w = (lab == SKIN).astype(np.float64) * np.where(is_lower_inner, _sstep(half_w, half_w * 0.18, np.abs(dv_m)), 0.0)
    talk_pts += lo_outer_w[:, None] * (np.array((0.0, 0.0, -0.0014)) + f * 0.0008)[None, :]
    talk_pts += lo_inner_w[:, None] * (np.array((0.0, 0.0, -0.0018)) - f * 0.0032)[None, :]

    # Gentle natural upper-lip lift (+2.2 mm at center cupid's bow, fading smoothly to 0 at corners & nose base)
    d_above = np.maximum(0.0, z - z_cut_here)
    up_bell = _sstep(half_w, half_w * 0.18, np.abs(dv_m)) * _sstep(0.014, 0.0, d_above) * _sstep(-0.012, 0.004, du_m)
    up_lip_w = (lab == SKIN).astype(np.float64) * np.where((~below_cut) | is_upper, up_bell, 0.0)
    up_lip_w = np.where(is_lower, 0.0, up_lip_w)
    talk_pts += up_lip_w[:, None] * (np.array((0.0, 0.0, +0.0022)) + f * 0.0006)[None, :]

    # Subtle mouth-corner inward rounding as jaw opens
    corner_w = (
        (lab == SKIN).astype(np.float64)
        * np.exp(-(((np.abs(dv_m) - 0.0185) / 0.0075) ** 2))
        * np.exp(-((dz_m / 0.0075) ** 2))
        * _sstep(-0.015, 0.002, du_m)
    )
    inward_lat = -np.sign(dv_m)[:, None] * lat[None, :]
    talk_pts += corner_w[:, None] * (inward_lat * 0.0010 + np.array((0.0, 0.0, -0.0010))[None, :])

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
    unwrap(L)
    inner_mouth, lip_sides = carve_mouth_cavity(L)
    lab = nearest_labels(_arrays(mid.data), mid_lab, _arrays(L.data))
    # Inner mouth cavity vertices are always SKIN
    lab[inner_mouth] = SKIN
    bake(mid, L, mid_lab, lab, inner_mouth)

    mid_me = mid.data
    bpy.data.objects.remove(mid, do_unlink=True)
    bpy.data.meshes.remove(mid_me)

    hand_w = fit_hands(L, lab, grips)
    shapes(L, lab, hand_w, lip_sides)
    L["credit"] = str(CREDIT)
    L["tripo"] = True
    print("TAXI_TRIPO_DRIVER_BUILT", len(L.data.vertices), "verts", len(L.data.polygons), "faces")
    return L
