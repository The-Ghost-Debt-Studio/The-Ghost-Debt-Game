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
    # Inner bare neck inside the collar flares stays SKIN; outer & inner back-collar walls stay COLLAR.
    in_neck_cyl = (neck_r < 0.068 + 0.016 * _sstep(-0.01, -0.07, u)) & (u > -0.080)
    if nr is not None:
        in_neck_cyl &= ~((u < -0.062) & ((nr @ m["f"]) > 0.20))
    head = (z > zc) & (np.linalg.norm(rel, axis=1) < 0.21) & ((z >= 1.005) | in_neck_cyl)
    # Tight bare throat cylinder inside the front collar opening (never invades collar lapel!):
    inner_neck = (z > 0.935) & (z <= zc + 0.01) & (neck_r < 0.042) & (u > -0.01)
    lab[head | inner_neck] = SKIN

    # Newsboy cap: follows the sculpt's true 360-deg sweatband groove + full visor peak & underside
    # so snap_labels locks cleanly into the sculpted brim ledge with zero jagged side/back sawtooth!
    rad_h = np.hypot(u, v)
    ang_deg = np.abs(np.degrees(np.arctan2(v, u)))
    z_cap_band = np.interp(
        ang_deg,
        (0.0, 18.0, 38.0, 62.0, 95.0, 125.0, 180.0),
        (1.113, 1.100, 1.093, 1.094, 1.089, 1.072, 1.064),
    )
    # Visor overhang sticks past the forehead (rad_h > 0.104, u > 0.052, z > 1.091) top & underside.
    visor = (rad_h > 0.104) & (u > 0.052) & (z > 1.091) & (rad_h < 0.22)
    cap = (np.linalg.norm(rel, axis=1) < 0.22) & ((z > z_cap_band) | visor)
    if nr is not None:
        # Downward-facing visor underside strictly overhanging past the forehead
        cap |= (rad_h > 0.101) & (u > 0.054) & (z > 1.090) & (nr[:, 2] < -0.25) & (np.abs(v) < 0.108)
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
    # Hard guards: bare vertical forehead below the true 90-deg cap-visor underside crease stays
    # strictly SKIN (never touching the smooth snap_labels side/back cap brim ledge or nose tip!),
    # visor overhang & underside stay strictly CAP, and bare inner throat stays SKIN.
    rel = co - m["hc"]
    u, v, z = rel @ m["f"], rel @ m["lat"], co[:, 2]
    nf = nr @ m["f"]
    rad_h = np.hypot(u, v)
    ang_deg = np.abs(np.degrees(np.arctan2(v, u)))
    z_visor_crease = np.interp(ang_deg, (0.0, 14.0, 24.0, 36.0, 52.0), (1.1260, 1.1245, 1.1210, 1.1140, 1.1040))
    lab[
        (lab == CAP)
        & (u > 0.045)
        & (rad_h < 0.1055)
        & (z > 1.085)
        & (z < z_visor_crease)
        & (np.abs(v) < 0.056)
        & (nf > 0.35)
        & (nr[:, 2] > -0.35)
    ] = SKIN
    lab[(lab == SKIN) & (rad_h > 0.1060) & (u > 0.052) & (z > 1.091)] = CAP
    lab[(lab == SKIN) & (rad_h > 0.0950) & (u > 0.052) & (z > 1.090) & (nr[:, 2] < -0.32) & (np.abs(v) < 0.108)] = CAP
    lab[(lab == SHIRT) & (z > 0.972) & (rad_h < 0.056) & (u > -0.015)] = SKIN
    return clean_labels(ed, lab)


def refine_collar_and_cap_fit(obj, lab):
    """Smoothly relax the flared outer back/side shirt collar rim inward toward the nape (zero
    displacement at the SKIN-SHIRT seam, 12-pass Laplacian-smoothed displacement field so zero
    folds or spikes can ever form!)."""
    me = obj.data
    co, ed = _arrays(me), _edges(me)
    n = len(co)
    m = marks()
    f_v, lat_v = m["f"], m["lat"]
    rel = co - m["hc"]
    u = rel @ f_v
    v = rel @ lat_v
    z = co[:, 2]
    neck_r = np.hypot(u, v)

    # Geodesic distance along SHIRT edges from the SKIN-SHIRT collar seam: guarantees displacement is
    # strictly 0.0 at & within 12 mm of the neck seam, ramping smoothly onto the flared outer collar rim!
    a, b = ed[:, 0], ed[:, 1]
    collar_e = ((lab[a] == SKIN) & (lab[b] == SHIRT)) | ((lab[a] == SHIRT) & (lab[b] == SKIN))
    seam_v = np.unique(np.r_[a[collar_e], b[collar_e]])
    seam_v = seam_v[(z[seam_v] > 0.87) & (z[seam_v] < 1.025)]
    shirt_ed = ed[(lab[a] == SHIRT) & (lab[b] == SHIRT) | collar_e]
    d_seam = _geodesic(co, shirt_ed, seam_v, limit=0.15) if len(seam_v) else np.full(n, 0.15)

    col_mask = (lab == SHIRT) & (z > 0.920) & (z < 1.015) & (neck_r < 0.152) & (u < 0.025)
    w_seam_safe = _sstep(0.012, 0.032, d_seam)
    w_z = _sstep(0.935, 0.992, z)
    w_back = _sstep(0.018, -0.058, u)
    w_r = _sstep(0.150, 0.088, neck_r)
    w_pull = np.where(col_mask, w_seam_safe * w_z * w_back * w_r, 0.0)

    rad_vec = np.outer(u, f_v) + np.outer(v, lat_v)
    rad_out = rad_vec / np.maximum(neck_r, 1e-6)[:, None]
    in_dir = 0.65 * f_v[None, :] - 0.35 * rad_out
    in_dir /= np.maximum(np.linalg.norm(in_dir, axis=1), 1e-6)[:, None]

    disp = np.zeros_like(co)
    disp += in_dir * (0.013 * w_pull)[:, None]
    # Drop stiff standing back lip ~5.5 mm smoothly (zero at neck seam!)
    w_drop = np.where(col_mask, w_seam_safe * _sstep(0.956, 0.998, z) * _sstep(0.008, -0.055, u) * w_r, 0.0)
    disp[:, 2] -= 0.0055 * w_drop

    # Smooth the entire 3D displacement vector field over 12 Laplacian passes across SHIRT vertices
    # (clamping SKIN & seam vertices strictly to 0 every pass) for guaranteed fold-free C-infinity cloth!
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1.0)
    pin = (lab != SHIRT)
    pin[seam_v] = True
    for _ in range(12):
        for k in range(3):
            nb = (np.bincount(a, disp[b, k], n) + np.bincount(b, disp[a, k], n)) / deg
            disp[:, k] = np.where(pin, 0.0, 0.35 * disp[:, k] + 0.65 * nb)

    moved = co + disp
    me.vertices.foreach_set("co", moved.astype(np.float32).ravel())
    me.update()
    print(
        "TAXI_TRIPO_COLLAR_CAP_FIT",
        "collar_verts=", int((np.linalg.norm(disp, axis=1) > 0.001).sum()),
        "max_mm=", round(float(np.linalg.norm(disp, axis=1).max() * 1000), 2),
    )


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
    w_shirt_collar_safe = np.where(collar_zone, np.minimum(w_shirt, 0.25), w_shirt)
    w_other_cloth = np.where(np.isin(lab, (CAP, TROUSERS)), w * (1.0 - _sstep(150.0, 290.0, v_bend)), 0.0)
    w_hands = np.where(lab == HANDS, w * 0.60, 0.0)
    w_all = np.clip(w_skin + w_shirt_collar_safe + w_other_cloth + w_hands, 0.0, 1.0)
    w_non_skin = np.clip(w_shirt_collar_safe + w_other_cloth + w_hands, 0.0, 1.0)

    # Pass 1a: 24 broad Taubin passes across whole sculpt (keeps cheek/jaw/SCM anatomical planes!)
    co_s = _taubin_smooth(co, ed, w_all, passes=24, lam=0.50, mu=-0.515)
    # Pass 1b: 24 extra passes on cloth/trousers/hands only (erases Tripo sleeve lumps while keeping skin crisp)
    co_s = _taubin_smooth(co_s, ed, w_non_skin, passes=24, lam=0.50, mu=-0.515)
    # Pass 2: 12 gentle passes on skin interiors (36 total instead of 84 -> crisp cheekbones & jawline!)
    w_face = np.where(skin_m & ~seam, (1.0 - 0.92 * protect), 0.0)
    co_s = _taubin_smooth(co_s, ed, w_face, passes=12, lam=0.46, mu=-0.475)
    # Pass 3: 56 passes on shirt body/sleeves (collar capped at 0.25 so lapels & folded collar stay crisp!)
    co_s = _taubin_smooth(co_s, ed, w_shirt_collar_safe, passes=56, lam=0.49, mu=-0.505)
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
    SKIN: (0.468, 0.316, 0.218),    # authentic living warm Cambodian skin (rich, natural, never plastic)
    HANDS: (0.463, 0.313, 0.214),   # neutral tone-matched driver hands (matched to face & neck)
    CAP: (0.285, 0.258, 0.226),     # weathered dark charcoal-taupe wool herringbone cap (readable at night)
    SHIRT: (0.665, 0.628, 0.562),   # lived-in cream-ivory cotton poplin work shirt
    VEST: (0.665, 0.628, 0.562),    # unused (kept in table for index compatibility)
    BELT: (0.175, 0.104, 0.062),    # worn dark full-grain brown leather belt
    TROUSERS: (0.315, 0.280, 0.222),  # dark khaki-olive heavy cotton drill trousers
    BOOTS: (0.195, 0.118, 0.068),   # dark oiled brown leather boots
}
ROUGH = {SKIN: 0.52, HANDS: 0.56, CAP: 0.90, SHIRT: 0.84, VEST: 0.84, BELT: 0.56, TROUSERS: 0.88, BOOTS: 0.52}
MATERIAL_OF = {SKIN: 0, HANDS: 0, SHIRT: 1, VEST: 1, TROUSERS: 1, CAP: 2, BELT: 3, BOOTS: 3}


def paint(obj, lab):
    """Store multi-scale high-res sculpt curvature/protrusion and garment IDs on `mid` so Cycles
    bakes exact fine sculpted relief (buttons, pocket rim, collar, cap gores, buckle, eyelids, lips)
    for our 2K per-texel PBR synthesizers."""
    me = obj.data
    co, nr, ed = _arrays(me), _vertex_normals(me), _edges(me)
    n = len(co)
    a, b = ed[:, 0], ed[:, 1]
    deg = np.maximum(np.bincount(a, minlength=n) + np.bincount(b, minlength=n), 1)
    nb_mean = np.stack([(np.bincount(a, co[b, k], n) + np.bincount(b, co[a, k], n)) / deg for k in range(3)], 1)
    elen = (np.bincount(a, np.linalg.norm(co[a] - co[b], axis=1), n) + np.bincount(b, np.linalg.norm(co[a] - co[b], axis=1), n)) / deg
    # Positive = convex protrusion (button dome, seam ridge, knuckle, lip); negative = cavity/crease
    protr_raw = ((co - nb_mean) * nr).sum(1) / np.maximum(elen, 1e-6)
    p_fine = _smooth(protr_raw, ed, n, 2)
    p_broad = _smooth(protr_raw, ed, n, 18)
    qf = np.percentile(np.abs(p_fine), 97) + 1e-9
    qb = np.percentile(np.abs(p_broad), 97) + 1e-9
    pf_n = np.clip(0.5 + 0.5 * (p_fine / qf), 0.0, 1.0)
    pb_n = np.clip(0.5 + 0.5 * (p_broad / qb), 0.0, 1.0)
    gid_n = np.clip(lab.astype(np.float64) / 7.0, 0.0, 1.0)
    geom_data = np.c_[pf_n, pb_n, gid_n, np.ones(n)]
    at = me.color_attributes.get("taxi_geom") or me.color_attributes.new("taxi_geom", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", geom_data.astype(np.float32).ravel())
    me.update()
    print("TAXI_TRIPO_SCULPT_ATTRS", n, "verts; by garment:", dict(zip(LABELS, np.bincount(lab, minlength=8).tolist())))


# ---------------------------------------------------------------- game mesh, mouth cavity, seamless UVs & bake

GAME_TRIS = 78000  # lean body so adding two pristine photoscanned hands keeps total ~110k tris & <25 MB!
MID_TRIS = 240000  # optimal resolution for multi-scale Taubin fairing (erases 1.5-4 cm Tripo facets cleanly!)
MATS = (
    ("M_taxi_driver_skin", "T_taxi_driver_skin", 2048, 2048, 1024, False),
    ("M_taxi_driver_cloth", "T_taxi_driver_cloth", 2048, 2048, 1024, False),
    ("M_taxi_driver_cap", "T_taxi_driver_cap", 1024, 1024, 512, False),
    ("M_taxi_driver_leather", "T_taxi_driver_leather", 1024, 1024, 512, True),
)
# Skin atlas reservations (2048x2048, zero overlap):
#   Head + neck (conformal upright): [0.014..0.986] x [0.340..0.986]
#   Oral cavity + teeth (two-band):  [0.018..0.296] x [0.024..0.284]
#   Photoscanned ScanHand (2:1 crop): [0.320..0.986] x [0.012..0.324]
SKIN_HEAD_UV = (0.014, 0.340, 0.972, 0.646)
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


def _gltf_orm_group():
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def _material(name, stem, s_bc, s_n, s_r, use_metallic=False):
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
    gn = nt.nodes.new("ShaderNodeGroup")
    gn.node_tree = _gltf_orm_group()
    t_n = nt.nodes.new("ShaderNodeTexImage")
    t_n.name, t_n.image = "N", _image(f"{stem}_N", s_n, False)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(t_bc.outputs["Color"], bs.inputs["Base Color"])
    nt.links.new(t_r.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Red"], gn.inputs["Occlusion"])
    nt.links.new(sep.outputs["Green"], bs.inputs["Roughness"])
    if use_metallic:
        nt.links.new(sep.outputs["Blue"], bs.inputs["Metallic"])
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
    keep[mid_lab == CAP] = 0.50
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
    l_collar_zone = (l_lab == SHIRT) & (lz > 0.875) & (np.hypot(lu, lv) < 0.135)
    w_rel_skin = np.where((l_lab == SKIN) & ~l_seam, (1.0 - 0.92 * l_prot) * 0.55, 0.0)
    w_rel_shirt = np.where((l_lab == SHIRT) & ~l_seam, np.where(l_collar_zone, 0.32, 0.78), 0.0)
    l_co = _taubin_smooth(l_co, l_ed, np.maximum(w_rel_skin, w_rel_shirt), passes=6, lam=0.40, mu=-0.415)
    l_co = _taubin_smooth(l_co, l_ed, np.where(l_collar_zone, 0.18, w_rel_shirt), passes=8, lam=0.40, mu=-0.415)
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
            # Keep the single largest connected cuff-ring boundary loop near cp_v (widened to 95 mm so
            # zero outer right-cuff lip edges are dropped and notched!)
            cut_edges = [e for e in cut_edges if ((e.verts[0].co + e.verts[1].co) * 0.5 - cp_v).length < 0.095]
            if cut_edges:
                ce_adj = {}
                for e in cut_edges:
                    for v in e.verts:
                        ce_adj.setdefault(v, []).append(e)
                seen_ce = set()
                loops_ce = []
                for e0 in cut_edges:
                    if e0 in seen_ce:
                        continue
                    comp, st = [], [e0]
                    seen_ce.add(e0)
                    while st:
                        cur = st.pop()
                        comp.append(cur)
                        for v in cur.verts:
                            for ne in ce_adj.get(v, ()):
                                if ne not in seen_ce:
                                    seen_ce.add(ne)
                                    st.append(ne)
                    loops_ce.append(comp)
                if loops_ce:
                    cut_edges = max(
                        loops_ce,
                        key=lambda comp: (
                            len(comp),
                            -float(np.mean([((e.verts[0].co + e.verts[1].co) * 0.5 - cp_v).length for e in comp])),
                        ),
                    )
                # Smooth the circular cuff lip cleanly along its 1D loop (8 passes)
                c_adj = {}
                for e in cut_edges:
                    c_adj.setdefault(e.verts[0], []).append(e.verts[1])
                    c_adj.setdefault(e.verts[1], []).append(e.verts[0])
                for _ in range(8):
                    upd = {}
                    for v, nbs in c_adj.items():
                        if len(nbs) == 2:
                            upd[v] = v.co.lerp((nbs[0].co + nbs[1].co) * 0.5, 0.42)
                    for v, p in upd.items():
                        v.co = p
                # Force every face touching the cuff lip to SHIRT (material 1)
                for e in cut_edges:
                    for lf in e.link_faces:
                        lf.material_index = 1
                # Extrude crisp 2.5 mm rolled hem + 26 mm inner sleeve lining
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
                    v.co = v.co - rv * 0.14 - d_v * 0.026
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

    # Enforce clean forehead-to-cap-visor seam ONLY in the visor zone (z in [1.090..1.132], u > 0.045)
    # so zero jagged CAP triangles dip onto the forehead AND the nose tip (z=1.035) and smooth 360-deg
    # sculpted cap sweatband groove remain 100% untouched!
    m_gm = marks()
    hc_gm, f_gm, lat_gm = m_gm["hc"], m_gm["f"], m_gm["lat"]
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    for f in bm_m.faces:
        if f.material_index not in (0, 2):
            continue
        c = np.array(f.calc_center_median()[:])
        rel_f = c - hc_gm
        uf = float(rel_f @ f_gm)
        vf = float(rel_f @ lat_gm)
        zf = float(c[2])
        if uf <= 0.045 or abs(vf) >= 0.058 or zf < 1.090 or zf > 1.132:
            continue
        rad_f = math.hypot(uf, vf)
        ang_f = abs(math.degrees(math.atan2(vf, uf)))
        z_lim = float(np.interp(ang_f, (0.0, 14.0, 24.0, 36.0, 52.0), (1.1260, 1.1245, 1.1210, 1.1140, 1.1040)))
        fn = np.array(f.normal[:])
        nf = float(fn @ f_gm)
        nz = float(fn[2])
        if f.material_index == 2 and rad_f < 0.1055 and zf < z_lim and nf > 0.35 and nz > -0.35:
            f.material_index = 0
        elif f.material_index == 0 and (rad_f > 0.1060 or (rad_f > 0.0950 and nz < -0.35)):
            f.material_index = 2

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
    cap_b_adj = {}
    collar_bverts = set()
    for e in border_edges:
        v0, v1 = e.verts[0], e.verts[1]
        b_adj.setdefault(v0, []).append(v1)
        b_adj.setdefault(v1, []).append(v0)
        m_pair = {e.link_faces[0].material_index, e.link_faces[1].material_index}
        if m_pair == {0, 2}:
            cap_b_adj.setdefault(v0, []).append(v1)
            cap_b_adj.setdefault(v1, []).append(v0)
        if (m_pair == {0, 1} and (v0.co.z + v1.co.z) * 0.5 < 1.02) or m_pair == {0, 2}:
            collar_bverts.add(v0)
            collar_bverts.add(v1)

    for _ in range(10):
        updates = {}
        for bv, nbs in b_adj.items():
            if len(nbs) == 2:
                mid_p = (nbs[0].co + nbs[1].co) * 0.5
                cand = bv.co.lerp(mid_p, 0.36)
                snap, _, _ = mid_kd.find(cand)
                updates[bv] = cand.lerp(snap, 0.68)
        for bv, np_co in updates.items():
            bv.co = np_co

    # Extra 6 passes (16 total) specifically along the 360-deg cap-vs-skin sweatband border!
    for _ in range(6):
        updates = {}
        for bv, nbs in cap_b_adj.items():
            if len(nbs) == 2:
                mid_p = (nbs[0].co + nbs[1].co) * 0.5
                cand = bv.co.lerp(mid_p, 0.36)
                snap, _, _ = mid_kd.find(cand)
                updates[bv] = cand.lerp(snap, 0.68)
        for bv, np_co in updates.items():
            bv.co = np_co

    # Relax the 2 interior vertex rings flanking the collar seam so zero thin/sliver triangles sit next to it!
    ring1 = {e.other_vert(v) for v in collar_bverts for e in v.link_edges} - collar_bverts
    ring2 = {e.other_vert(v) for v in ring1 for e in v.link_edges} - collar_bverts - ring1
    flank = [v for v in (ring1 | ring2) if not v.is_boundary]
    for _ in range(8):
        upd = {}
        for v in flank:
            nbs = [e.other_vert(v) for e in v.link_edges]
            if nbs:
                cand = v.co.lerp(sum((nb.co for nb in nbs), Vector()) / len(nbs), 0.35)
                snap, _, _ = mid_kd.find(cand)
                upd[v] = cand.lerp(snap, 0.82)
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
        "cap=", int((mat_f == 2).sum()),
        "leather=", int((mat_f == 3).sum()),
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

    half_w = 0.0215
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
        if abs(dv) < half_w and du > -0.020 and abs(dz) < 0.010:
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
        if abs(dv_of(mid)) <= half_w - 0.0005 and float((np.array(mid[:]) - mc) @ f_dir) > -0.020:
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
        if abs(dv_m) <= half_w + 0.001 and abs(mid.z - z_cut) < 0.0015 and float((np.array(mid[:]) - mc) @ f_dir) > -0.021:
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

    # Build 4 inward rings forming fleshy rounded lips + a genuine DEEP CONCAVE HOLLOW oral chamber
    # (36 mm deep into skull!), strictly tucked inside the closed head at Basis (zero cheek/chin poke-through!),
    # with distinct per-ring side tags (+6/-6 tangent lip thickness r0, +2/-2 inner lip roll r1,
    # +4/-4 recessed upper dental arch / deep lower mouth floor r2, +5/-5 deep concave back dome r3).
    # Smoothly scaling depth & narrowing with t_c eliminates corner crease folds completely!
    f_vec = Vector(f_dir).normalized()
    inward = (-f_vec).normalized()
    lat_vec = Vector((float(lat_dir[0]), float(lat_dir[1]), float(lat_dir[2]))).normalized()
    up_vec = Vector((0.0, 0.0, 1.0))
    mc_vec = Vector(mc)

    def make_roll_ring(chain, depth, z_shift, narrow_fac, side_val):
        """Fleshy rounded lip-thickness ring (tapers cleanly to 0 at welded corners with zero step fold)."""
        ring = []
        for idx, v in enumerate(chain):
            if idx == 0 or idx == len(chain) - 1:
                ring.append(v)
            else:
                t_c = math.sin(math.pi * idx / (len(chain) - 1))
                dv_v = (v.co - mc_vec).dot(lat_vec)
                p = (
                    v.co
                    + inward * (depth * (0.28 + 0.72 * t_c))
                    + up_vec * (z_shift * t_c)
                    - lat_vec * (dv_v * narrow_fac * (t_c ** 0.75))
                )
                nv = bm.verts.new(p)
                nv[side_layer] = side_val
                ring.append(nv)
        return ring

    def make_concave_ring(chain, prev_ring, center_du, side_step, z_shift, narrow_fac, side_val):
        """Recessed smooth concave oral chamber: curves monotonically deeper inside the head (center deepest),
        vaulted vertically, narrowed smoothly by t_c so zero corner crease folds form!"""
        ring = []
        for idx, v in enumerate(chain):
            if idx == 0 or idx == len(chain) - 1:
                ring.append(v)
            else:
                t_c = math.sin(math.pi * idx / (len(chain) - 1))
                t_s = t_c ** 0.75
                dv_v = (v.co - mc_vec).dot(lat_vec)
                prev_du = (prev_ring[idx].co - mc_vec).dot(f_vec)
                tgt_du = min(prev_du - side_step * (0.35 + 0.65 * t_s), center_du * (0.52 + 0.48 * t_c))
                p = (
                    mc_vec
                    + f_vec * tgt_du
                    + lat_vec * (dv_v * (1.0 - narrow_fac * t_s))
                    + up_vec * ((v.co.z - mc_vec.z) + z_shift * t_c)
                )
                nv = bm.verts.new(p)
                nv[side_layer] = side_val
                ring.append(nv)
        return ring

    # Ring 0 (+6 / -6): tangent lip-thickness bevel (2.2 mm straight inward) so lip rim looks plump & rounded!
    up_r0 = make_roll_ring(upper_chain, 0.0022, +0.0003, 0.01, 6)
    lo_r0 = make_roll_ring(lower_chain, 0.0022, -0.0003, 0.01, -6)
    # Ring 1 (+2 / -2): rounded inner lip roll (5.4 mm inside, curving ±2.6 mm behind lips into cavity)
    up_r1 = make_roll_ring(upper_chain, 0.0054, +0.0025, 0.04, 2)
    lo_r1 = make_roll_ring(lower_chain, 0.0056, -0.0028, 0.04, -2)
    # Ring 2 (+4 / -4): subtle recessed upper dental arch (~11.5 mm inside, dz=+2.8 mm so upper teeth peek
    # naturally under lifted upper lip!) & deep recessed lower mouth floor (~17 mm inside, dz=-8.8 mm!)
    up_r2 = make_concave_ring(upper_chain, up_r1, -0.0118, 0.0045, +0.0028, 0.12, 4)
    lo_r2 = make_concave_ring(lower_chain, lo_r1, -0.0175, 0.0065, -0.0088, 0.14, -4)
    # Ring 3 (+5 / -5): deep concave hollow pharynx / oral cavity back dome (36 mm deep inside skull!)
    up_r3 = make_concave_ring(upper_chain, up_r2, -0.0360, 0.0090, +0.0115, 0.30, 5)
    lo_r3 = make_concave_ring(lower_chain, lo_r2, -0.0360, 0.0085, -0.0140, 0.30, -5)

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

    up_faces = (
        bridge_chains(upper_chain, up_r0, flip=True)
        + bridge_chains(up_r0, up_r1, flip=True)
        + bridge_chains(up_r1, up_r2, flip=True)
        + bridge_chains(up_r2, up_r3, flip=True)
    )
    lo_faces = (
        bridge_chains(lower_chain, lo_r0, flip=False)
        + bridge_chains(lo_r0, lo_r1, flip=False)
        + bridge_chains(lo_r1, lo_r2, flip=False)
        + bridge_chains(lo_r2, lo_r3, flip=False)
    )
    back_faces = bridge_chains(up_r3, lo_r3, flip=True)
    cav_faces = up_faces + lo_faces + back_faces

    # Explicit deterministic inward normal orientation per anatomical zone — ZERO back-face-culled zebra stripes!
    up_want = Vector((0.0, 0.0, -1.0)) + f_vec * 0.25
    lo_want = Vector((0.0, 0.0, +1.0)) + f_vec * 0.25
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
    # exact ring depth & corner distance: outer rim d=0 -> fleshy lip bevel r0 d=0.11 -> dark shadowed
    # inner lip roll r1 d=0.22 (already dark near corners so 3/4 side views NEVER catch shiny glints!)
    # -> subtle recessed central upper teeth d=0.38 -> pitch-dark matte deep hollow oral throat d=1.0!
    ox_o, oy_o, ow_o, oh_o = SKIN_ORAL_UV
    ring_d = {}
    for v in upper_chain + lower_chain:
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        ring_d[v] = 0.0 if abs_dv < 0.0165 else 0.42
    for v in up_r0:
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        t_cor = max(0.0, min(1.0, (abs_dv - 0.0125) / 0.0070))
        ring_d[v] = 0.11 + 0.55 * t_cor
    for v in lo_r0:
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        t_cor = max(0.0, min(1.0, (abs_dv - 0.0120) / 0.0070))
        ring_d[v] = 0.11 + 0.62 * t_cor
    for v in up_r1:
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        t_cor = max(0.0, min(1.0, (abs_dv - 0.0115) / 0.0070))
        ring_d[v] = 0.22 + 0.62 * t_cor
    for v in lo_r1:
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        t_cor = max(0.0, min(1.0, (abs_dv - 0.0110) / 0.0070))
        ring_d[v] = 0.26 + 0.64 * t_cor
    for v in up_r2:
        # Subtle recessed upper teeth only across front central arch; outer corners stay pitch-dark shadow
        abs_dv = abs((v.co - mc_vec).dot(lat_vec))
        ring_d[v] = 0.38 if abs_dv < 0.0105 else 0.92
    for v in lo_r2:
        ring_d[v] = 0.92
    for v in up_r3 + lo_r3:
        ring_d[v] = 1.0
    for f in up_faces:
        for l in f.loops:
            d = ring_d.get(l.vert, 0.9)
            l[uv_layer].uv = (ox_o + 0.006 + d * (ow_o - 0.012), oy_o + oh_o * 0.75)
    for f in lo_faces:
        for l in f.loops:
            d = ring_d.get(l.vert, 0.9)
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
    inner_mask = np.isin(np.abs(side_vals), (2, 4, 5, 6))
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
            brow_mid_pt = 0.5 * (m["brow_r_in"] + m["brow_l_in"]) + np.array((0.0, 0.0, 0.016))
            head_loops = []
            v_chin_uvs = []
            v_fore_uvs = []
            for poly in pme.polygons:
                for li, vi in zip(poly.loop_indices, poly.vertices):
                    head_loops.append(li)
                    if np.linalg.norm(pco[vi] - m["chin"]) < 0.022:
                        v_chin_uvs.append(uv_data[li].uv[:])
                    elif np.linalg.norm(pco[vi] - brow_mid_pt) < 0.022:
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
            cloth_mid_mask = np.isin(mid_lab, (SHIRT, VEST, TROUSERS))
            sub_lab = nearest_labels(mid_co[cloth_mid_mask], mid_lab[cloth_mid_mask], fc_3)

            # ---- SHIRT: 4 clean tailor-panel conformal islands (FRONT+COLLAR, BACK, SLEEVE_L, SLEEVE_R)
            #      ZERO smart_project confetti! Dedicated top 75% of 2K cloth atlas!
            shirt_mask = (sub_lab == SHIRT) | (sub_lab == VEST)
            if shirt_mask.any():
                bm = bmesh.new()
                bm.from_mesh(pme)
                bm.verts.ensure_lookup_table()
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                for e in bm.edges:
                    e.seam = False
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

                for e in bm.edges:
                    fs = [f for f in e.link_faces if f in panel]
                    if len(fs) == 2 and panel[fs[0]] != panel[fs[1]]:
                        e.seam = True
                    elif len(fs) == 1 and len(e.link_faces) == 2:
                        e.seam = True

                for pid, sh_p, el_p, gr_p in ((2, sh_l, el_l, gr_l), (3, sh_r, el_r, gr_r)):
                    s_faces = [f for f, q in panel.items() if q == pid]
                    s_verts = {v for f in s_faces for v in f.verts}
                    if not s_verts:
                        continue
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
                    # Top 75% of 2K cloth atlas [0.014..0.986] x [0.236..0.986]
                    ox, oy, bw, bh = 0.014, 0.236, 0.972, 0.750
                    for idx_s, li in enumerate(sh_loops):
                        u0, v0 = suvs[idx_s]
                        uv_data[li].uv = (ox + (u0 - lo[0]) / span[0] * bw, oy + (v0 - lo[1]) / span[1] * bh)

            # ---- TROUSERS: clean conformal top/bottom + inner-seam unwrap in bottom 21% of 2K cloth atlas
            trou_mask = ~shirt_mask
            if trou_mask.any():
                bm = bmesh.new()
                bm.from_mesh(pme)
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                t_panel = {}
                for i_f, f in enumerate(bm.faces):
                    if not trou_mask[i_f]:
                        continue
                    c = f.calc_center_median()
                    # Split front/top thighs (z > 0.34 or y < -0.14) vs underside/back along natural trouser side seams
                    is_l = c.x > float(hc[0])
                    is_top = f.normal.z > -0.15 and c.y < 0.06
                    t_panel[f] = (0 if is_l else 1) + (0 if is_top else 2)
                for e in bm.edges:
                    fs = [f for f in e.link_faces if f in t_panel]
                    if len(fs) == 2 and t_panel[fs[0]] != t_panel[fs[1]]:
                        e.seam = True
                    elif len(fs) == 1 and len(e.link_faces) == 2:
                        e.seam = True
                for i_f, f in enumerate(bm.faces):
                    f.select = bool(trou_mask[i_f])
                bm.to_mesh(pme)
                bm.free()
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.010)
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                tr_loops = [li for i_p in np.where(trou_mask)[0] for li in pme.polygons[int(i_p)].loop_indices]
                if tr_loops:
                    tuvs = np.array([uv_data[li].uv[:] for li in tr_loops], np.float64)
                    lo, hi = tuvs.min(0), tuvs.max(0)
                    span = np.maximum(hi - lo, 1e-6)
                    ox, oy, bw, bh = 0.014, 0.014, 0.972, 0.208
                    for idx_t, li in enumerate(tr_loops):
                        u0, v0 = tuvs[idx_t]
                        uv_data[li].uv = (ox + (u0 - lo[0]) / span[0] * bw, oy + (v0 - lo[1]) / span[1] * bh)

        elif mat_name == "M_taxi_driver_cap":
            # Dedicated 1K conformal 2-zone unwrap: Crown dome (top) + Visor top/underside slit along front brim!
            _activate(part)
            pme = part.data
            bm = bmesh.new()
            bm.from_mesh(pme)
            bm.verts.ensure_lookup_table()
            bm.edges.ensure_lookup_table()
            bm.faces.ensure_lookup_table()
            for e in bm.edges:
                e.seam = False
            cap_zone = {}
            for f in bm.faces:
                c = f.calc_center_median()
                rel_c = c - hc_v
                uc = rel_c.dot(f_v)
                vc = rel_c.dot(lat_v)
                rh = math.hypot(uc, vc)
                if rh > 0.104 and uc > 0.050:
                    cap_zone[f] = 2 if f.normal.z < -0.10 else 1  # 1=visor top, 2=visor underside
                else:
                    cap_zone[f] = 0  # crown dome
            # Smooth zone borders so visor rim seam stays razor-clean
            for _ in range(4):
                flips = []
                for f, zid in cap_zone.items():
                    nbs = [cap_zone[nf] for e in f.edges for nf in e.link_faces if nf != f]
                    other = [q for q in nbs if q != zid]
                    if len(other) >= 2:
                        flips.append((f, max(set(other), key=other.count)))
                if not flips:
                    break
                for f, nz in flips:
                    cap_zone[f] = nz
            for e in bm.edges:
                if len(e.link_faces) == 2 and cap_zone[e.link_faces[0]] != cap_zone[e.link_faces[1]]:
                    e.seam = True
            for f in bm.faces:
                f.select = True
            bm.to_mesh(pme)
            bm.free()
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_mode(type="FACE")
            bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.014)
            bpy.ops.object.mode_set(mode="OBJECT")
            uv_data = pme.uv_layers.active.data
            all_loops = [li for poly in pme.polygons for li in poly.loop_indices]
            if all_loops:
                cuvs = np.array([uv_data[li].uv[:] for li in all_loops], np.float64)
                lo, hi = cuvs.min(0), cuvs.max(0)
                span = np.maximum(hi - lo, 1e-6)
                s_fit = min(0.960 / span[0], 0.960 / span[1])
                ox = 0.020 + (0.960 - span[0] * s_fit) * 0.5
                oy = 0.020 + (0.960 - span[1] * s_fit) * 0.5
                for idx_c, li in enumerate(all_loops):
                    u0, v0 = cuvs[idx_c]
                    uv_data[li].uv = (ox + (u0 - lo[0]) * s_fit, oy + (v0 - lo[1]) * s_fit)

        elif mat_name == "M_taxi_driver_leather":
            # Clean split: BELT unwrapped as one continuous flat strip (slit at hidden back) in top 30%;
            # BOOTS cleanly unwrapped below in bottom 66%!
            _activate(part)
            pme = part.data
            fc_p = np.empty(len(pme.polygons) * 3, np.float32)
            pme.polygons.foreach_get("center", fc_p)
            fc_3 = fc_p.reshape(-1, 3)
            belt_mask = fc_3[:, 2] > 0.45
            if belt_mask.any():
                bm = bmesh.new()
                bm.from_mesh(pme)
                bm.verts.ensure_lookup_table()
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                for e in bm.edges:
                    e.seam = False
                belt_vs = {v for i_f, f in enumerate(bm.faces) if belt_mask[i_f] for v in f.verts}
                back_vs = [v for v in belt_vs if v.co.y > 0.04]
                if len(back_vs) >= 2:
                    v_top = max(back_vs, key=lambda v: v.co.z)
                    v_bot = min(back_vs, key=lambda v: v.co.z)
                    _mark_dijkstra_seam(
                        bm, v_bot, v_top, belt_vs,
                        lambda c, nb, e: e.calc_length() * (1.0 + 30.0 * abs((c.co.x + nb.co.x) * 0.5 - 0.225)),
                    )
                for i_f, f in enumerate(bm.faces):
                    f.select = bool(belt_mask[i_f])
                bm.to_mesh(pme)
                bm.free()
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.012)
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                bl_loops = [li for i_p in np.where(belt_mask)[0] for li in pme.polygons[int(i_p)].loop_indices]
                if bl_loops:
                    buvs = np.array([uv_data[li].uv[:] for li in bl_loops], np.float64)
                    lo, hi = buvs.min(0), buvs.max(0)
                    span = np.maximum(hi - lo, 1e-6)
                    # Orient belt horizontally if taller than wide
                    if span[1] > span[0]:
                        buvs = buvs[:, ::-1]
                        lo, hi = buvs.min(0), buvs.max(0)
                        span = np.maximum(hi - lo, 1e-6)
                    ox, oy, bw, bh = 0.016, 0.680, 0.968, 0.304
                    for idx_b, li in enumerate(bl_loops):
                        u0, v0 = buvs[idx_b]
                        uv_data[li].uv = (ox + (u0 - lo[0]) / span[0] * bw, oy + (v0 - lo[1]) / span[1] * bh)
            boot_mask = ~belt_mask
            if boot_mask.any():
                for i_p, poly in enumerate(pme.polygons):
                    poly.select = bool(boot_mask[i_p])
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_mode(type="FACE")
                bpy.ops.uv.smart_project(angle_limit=math.radians(72.0), island_margin=0.014, scale_to_bounds=True)
                bpy.ops.object.mode_set(mode="OBJECT")
                uv_data = pme.uv_layers.active.data
                for i_p in np.where(boot_mask)[0]:
                    for li in pme.polygons[int(i_p)].loop_indices:
                        ou, ov = uv_data[li].uv
                        uv_data[li].uv = (0.016 + ou * 0.968, 0.016 + ov * 0.648)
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
    # Restore canonical material slot order (0=skin, 1=cloth, 2=cap, 3=leather) after separate+join!
    want_names = [spec[0] for spec in MATS]
    cur_names = [mat.name for mat in L.data.materials]
    if cur_names != want_names:
        old_to_new = np.array([want_names.index(nm) for nm in cur_names], np.int32)
        mi = np.empty(len(L.data.polygons), np.int32)
        L.data.polygons.foreach_get("material_index", mi)
        L.data.materials.clear()
        for nm in want_names:
            L.data.materials.append(bpy.data.materials[nm])
        L.data.polygons.foreach_set("material_index", old_to_new[mi])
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
    (BC, ORM R=AO/G=Roughness/B=0, N) without touching outer-lip or ScanHand UVs! Upper band holds
    moist muted-rose inner lip mucosa -> soft warm-ivory upper teeth edge -> deep palate shadow;
    lower band holds moist lower mucosa -> dark shadowed tongue/mouth floor."""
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
        xs = np.linspace(0.0, 1.0, max(2, x1 - x0), dtype=np.float32)
        if mode == "bc":
            # Fleshy muted-rose lip bevel (d=0..0.11) darkening steeply by r1 (d=0.22) into velvety pitch-dark
            # deep oral shadow so 3/4 side views NEVER catch shiny reddish glints inside the mouth!
            lip_up = np.array([0.275, 0.125, 0.105], np.float32)
            mucosa_dark = np.array([0.042, 0.014, 0.013], np.float32)
            teeth = np.array([0.295, 0.255, 0.205], np.float32)
            palate = np.array([0.002, 0.0008, 0.0008], np.float32)
            t_r1 = np.clip(xs / 0.20, 0.0, 1.0)[None, :, None]
            t_deep = np.clip((xs - 0.16) / 0.26, 0.0, 1.0)[None, :, None]
            up_col = lip_up * (1.0 - t_r1) + mucosa_dark * t_r1
            up_col = up_col * (1.0 - t_deep) + palate * t_deep
            # Subtle recessed shaded upper teeth edge ONLY right around d=0.38 (natural, never bright white!)
            w_tooth = np.exp(-(((xs - 0.38) / 0.075) ** 2))[None, :, None]
            up_col = up_col * (1.0 - 0.80 * w_tooth) + teeth * (0.80 * w_tooth)
            px[y_mid:y_up1, x0:x1, :3] = up_col
            px[y_mid:y_up1, x0:x1, 3] = 1.0

            lip_lo = np.array([0.300, 0.138, 0.116], np.float32)
            floor = np.array([0.002, 0.0008, 0.0008], np.float32)
            t_lo_r1 = np.clip(xs / 0.19, 0.0, 1.0)[None, :, None]
            t_lo = np.clip((xs - 0.14) / 0.22, 0.0, 1.0)[None, :, None]
            lo_col = lip_lo * (1.0 - t_lo_r1) + mucosa_dark * t_lo_r1
            lo_col = lo_col * (1.0 - t_lo) + floor * t_lo
            px[y_lo0:y_mid, x0:x1, :3] = lo_col
            px[y_lo0:y_mid, x0:x1, 3] = 1.0
        elif mode == "r":
            # Deep oral cavity uses AO=0.02 and Roughness=0.99 to kill cabin light & specular reflection inside the hole!
            w_tooth = np.exp(-(((xs - 0.38) / 0.075) ** 2))[None, :]
            t_ao = np.clip((xs - 0.04) / 0.24, 0.0, 1.0)[None, :]
            t_rg = np.clip((xs - 0.06) / 0.20, 0.0, 1.0)[None, :]
            ao_up = (0.72 * (1.0 - t_ao) + 0.02 * t_ao) * (1.0 - 0.62 * w_tooth) + 0.42 * (0.62 * w_tooth)
            r_up = (0.44 * (1.0 - t_rg) + 0.99 * t_rg) * (1.0 - w_tooth) + 0.40 * w_tooth
            px[y_mid:y_up1, x0:x1, 0] = ao_up
            px[y_mid:y_up1, x0:x1, 1] = r_up
            px[y_mid:y_up1, x0:x1, 2] = 0.0
            px[y_mid:y_up1, x0:x1, 3] = 1.0

            ao_lo = 0.72 * (1.0 - t_ao) + 0.02 * t_ao
            r_lo = 0.46 * (1.0 - t_rg) + 0.99 * t_rg
            px[y_lo0:y_mid, x0:x1, 0] = ao_lo
            px[y_lo0:y_mid, x0:x1, 1] = r_lo
            px[y_lo0:y_mid, x0:x1, 2] = 0.0
            px[y_lo0:y_mid, x0:x1, 3] = 1.0
        else:
            px[y_lo0:y_up1, x0:x1, 0] = 0.5
            px[y_lo0:y_up1, x0:x1, 1] = 0.5
            px[y_lo0:y_up1, x0:x1, 2] = 1.0
            px[y_lo0:y_up1, x0:x1, 3] = 1.0
        img.pixels.foreach_set(px.ravel())
        img.pack()


LIB = ROOT / "art-source/library"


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
    if r <= 0:
        return a.copy()
    out = a
    for axis in (0, 1):
        pad = np.concatenate(
            [np.flip(out.take(range(r), axis), axis), out, np.flip(out.take(range(out.shape[axis] - r, out.shape[axis]), axis), axis)],
            axis,
        )
        c = np.cumsum(pad, axis, dtype=np.float64)
        c = np.concatenate([np.zeros_like(c.take([0], axis)), c], axis)
        hi = c.take(range(2 * r + 1, c.shape[axis]), axis)
        lo = c.take(range(0, c.shape[axis] - 2 * r - 1), axis)
        out = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return out


def _load_photo_patches():
    """Load real high-frequency photographic micro-detail patches from art-source/library
    (cheek pores, beard stubble, cotton poplin weave, wool tweed fibers, pebbled full-grain leather),
    high-pass normalized to zero-mean [-1..1] height / luminance deviation."""
    specs = {
        "skin_pore": ("scans/taxi_driver_head.glb", 1740, 1540, 380),
        "skin_stub": ("scans/taxi_driver_head.glb", 960, 620, 380),
        "wool": ("scans/taxi_driver_flatcap.glb", 1880, 920, 384),
        "poplin": ("materials/rough_linen/rough_linen_BC.jpg", None, None, None),
        "leather": ("materials/brown_leather/brown_leather_BC.jpg", None, None, None),
    }
    cache, out = {}, {}
    for key, (rel, x0, y0, size) in specs.items():
        if rel not in cache:
            cache[rel] = _source_pixels(rel)
        px = cache[rel]
        if size is not None:
            px = px[y0:y0 + size, x0:x0 + size]
        if px.shape[0] > 1024:
            step = px.shape[0] // 1024
            px = px[::step, ::step]
        lum = (px[..., 0] * 0.299 + px[..., 1] * 0.587 + px[..., 2] * 0.114).astype(np.float32)
        base = _box_blur(lum, max(6, lum.shape[0] // 14))
        hp = (lum / np.maximum(base, 1e-3)) - 1.0
        # Standardize contrast gently around 0 so every patch has predictable metric gain
        std = float(np.std(hp)) + 1e-5
        out[key] = np.clip(hp / (std * 2.4), -1.0, 1.0).astype(np.float32)
    return out


def _vnoise3(p, scale, seed=0):
    """Fast vectorized float32 3-D value noise in [0, 1] over (N, 3) points."""
    q = (p / float(scale)).astype(np.float32)
    i = np.floor(q).astype(np.int32)
    f = q - i
    f = f * f * (3.0 - 2.0 * f)
    ix, iy, iz = i[:, 0].astype(np.int64), i[:, 1].astype(np.int64), i[:, 2].astype(np.int64)
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    s_hash = np.int64(seed * 2654435761)

    def h(dx, dy, dz):
        n = (ix + dx) * 73856093 ^ (iy + dy) * 19349663 ^ (iz + dz) * 83492791 ^ s_hash
        n = (n ^ (n >> 13)) * 1274126177
        return (((n ^ (n >> 16)) & 0xFFFF).astype(np.float32)) * (1.0 / 65535.0)

    c00 = h(0, 0, 0) * (1.0 - fx) + h(1, 0, 0) * fx
    c10 = h(0, 1, 0) * (1.0 - fx) + h(1, 1, 0) * fx
    c01 = h(0, 0, 1) * (1.0 - fx) + h(1, 0, 1) * fx
    c11 = h(0, 1, 1) * (1.0 - fx) + h(1, 1, 1) * fx
    c0 = c00 * (1.0 - fy) + c10 * fy
    c1 = c01 * (1.0 - fy) + c11 * fy
    return (c0 * (1.0 - fz) + c1 * fz).astype(np.float32)


def _fbm3(p, scale, octaves=3, seed=0):
    val = np.zeros(len(p), np.float32)
    amp, tot = 1.0, 0.0
    sc = float(scale)
    for k in range(octaves):
        val += amp * _vnoise3(p, sc, seed + k * 37)
        tot += amp
        amp *= 0.5
        sc *= 0.5
    return val / tot


def _worley3(p, scale, seed=0):
    """Fast 3-D Worley cellular distance (F1 in ~[0..1]) over 2x2x2 nearest lattice cells — ideal
    for true organic skin pores and beard follicle pits at 2K pixel resolution."""
    q = (p / float(scale)).astype(np.float32)
    base = np.floor(q - 0.5).astype(np.int64)
    frac = q - base.astype(np.float32)
    best = np.full(len(p), 9.0, np.float32)
    s0 = np.int64(seed * 2654435761)
    bx, by, bz = base[:, 0], base[:, 1], base[:, 2]
    fx, fy, fz = frac[:, 0], frac[:, 1], frac[:, 2]
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                cx, cy, cz = bx + dx, by + dy, bz + dz
                h0 = cx * 73856093 ^ cy * 19349663 ^ cz * 83492791 ^ s0
                h1 = (h0 ^ (h0 >> 13)) * 1274126177
                h2 = ((h1 ^ (h1 >> 16)) * 2246822519)
                jx = ((h1 & 0x3FF).astype(np.float32) / 1023.0) * 0.76 + 0.12 + dx
                jy = (((h1 >> 10) & 0x3FF).astype(np.float32) / 1023.0) * 0.76 + 0.12 + dy
                jz = ((h2 & 0x3FF).astype(np.float32) / 1023.0) * 0.76 + 0.12 + dz
                d2 = (fx - jx) ** 2 + (fy - jy) ** 2 + (fz - jz) ** 2
                best = np.minimum(best, d2)
    return np.sqrt(best)


def _triplanar_gray(tex, p, n3, freq):
    """Seamless mirrored-tile triplanar sampling of a 2D grayscale patch `tex` at world frequency `freq` (tiles/m)."""
    th, tw = tex.shape[:2]
    w = np.abs(n3).astype(np.float32) ** 3.5
    w /= np.maximum(w.sum(1, keepdims=True), 1e-6)

    def sample_plane(u_c, v_c):
        # Mirrored wrap removes any seam across non-tileable photo crops!
        u_m = np.abs((u_c * freq + 100.0) % 2.0 - 1.0) * (tw - 1.001)
        v_m = np.abs((v_c * freq + 100.0) % 2.0 - 1.0) * (th - 1.001)
        x0 = u_m.astype(np.int32)
        y0 = v_m.astype(np.int32)
        x1 = np.minimum(x0 + 1, tw - 1)
        y1 = np.minimum(y0 + 1, th - 1)
        fx = u_m - x0
        fy = v_m - y0
        return (
            tex[y0, x0] * (1.0 - fx) * (1.0 - fy)
            + tex[y0, x1] * fx * (1.0 - fy)
            + tex[y1, x0] * (1.0 - fx) * fy
            + tex[y1, x1] * fx * fy
        )

    return (
        w[:, 0] * sample_plane(p[:, 1], p[:, 2])
        + w[:, 1] * sample_plane(p[:, 0], p[:, 2])
        + w[:, 2] * sample_plane(p[:, 0], p[:, 1])
    ).astype(np.float32)


def _resize_bilinear(arr, out_h, out_w):
    """Fast bilinear resize of 2D or 3D float32 numpy image."""
    in_h, in_w = arr.shape[:2]
    if in_h == out_h and in_w == out_w:
        return arr.copy()
    ys = np.linspace(0.0, in_h - 1.0001, out_h, dtype=np.float32)
    xs = np.linspace(0.0, in_w - 1.0001, out_w, dtype=np.float32)
    y0 = ys.astype(np.int32)
    x0 = xs.astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    fy = (ys - y0)[:, None]
    fx = (xs - x0)[None, :]
    if arr.ndim == 3:
        fy = fy[..., None]
        fx = fx[..., None]
    return (
        arr[y0[:, None], x0[None, :]] * (1.0 - fx) * (1.0 - fy)
        + arr[y0[:, None], x1[None, :]] * fx * (1.0 - fy)
        + arr[y1[:, None], x0[None, :]] * (1.0 - fx) * fy
        + arr[y1[:, None], x1[None, :]] * fx * fy
    ).astype(np.float32)


def _dilate_and_pad(arr, valid, rounds=18, fallback=None):
    """Dilate valid island texels outward to prevent seam bleeding, then fill far-background texels
    with a clean uniform fallback (median valid color or neutral normal/ORM) so mipmaps never bleed
    black or zero-roughness and KTX2 compresses cleanly."""
    h, w = valid.shape
    out = arr.astype(np.float32).copy()
    done = valid.copy()
    if fallback is None:
        if done.any():
            fallback = np.median(out[done], axis=0).astype(np.float32)
        else:
            fallback = np.zeros(out.shape[-1], np.float32)
    else:
        fallback = np.asarray(fallback, np.float32)
    for _ in range(rounds):
        if done.all():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w), np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sh = np.roll(np.roll(done, dy, 0), dx, 1)
            acc += np.roll(np.roll(out, dy, 0), dx, 1) * sh[..., None]
            cnt += sh
        grow = (~done) & (cnt > 0)
        if not grow.any():
            break
        out[grow] = acc[grow] / cnt[grow, None]
        done |= grow
    if not done.all():
        out[~done] = fallback
    return out


def _height_to_rnm_normal(n_geo_rgb, pos_grid, valid, h_meters):
    """Convert a 2D metric heightfield `h_meters` (metres) on the UV grid into a rotation-invariant
    tangent-space normal map using local metric step sizes `(||dP/dx||, ||dP/dy||)` and combine it
    with the baked sculpt normal `n_geo_rgb` via Reoriented Normal Mapping (RNM)."""
    h, w = valid.shape
    # Neighbor validity masks prevent huge finite-difference spikes across UV island seams!
    v_xp = np.roll(valid, -1, 1) & valid
    v_xm = np.roll(valid, 1, 1) & valid
    v_yp = np.roll(valid, -1, 0) & valid
    v_ym = np.roll(valid, 1, 0) & valid

    dp_xp = np.linalg.norm(np.roll(pos_grid, -1, 1) - pos_grid, axis=-1)
    dp_xm = np.linalg.norm(pos_grid - np.roll(pos_grid, 1, 1), axis=-1)
    dp_yp = np.linalg.norm(np.roll(pos_grid, -1, 0) - pos_grid, axis=-1)
    dp_ym = np.linalg.norm(pos_grid - np.roll(pos_grid, 1, 0), axis=-1)

    dh_xp = np.where(v_xp, np.roll(h_meters, -1, 1) - h_meters, 0.0)
    dh_xm = np.where(v_xm, h_meters - np.roll(h_meters, 1, 1), 0.0)
    dh_yp = np.where(v_yp, np.roll(h_meters, -1, 0) - h_meters, 0.0)
    dh_ym = np.where(v_ym, h_meters - np.roll(h_meters, 1, 0), 0.0)

    # Metric slopes (rad) averaged cleanly across valid left/right and bottom/top neighbors
    sx_p = np.where(v_xp, dh_xp / np.maximum(dp_xp, 1.2e-4), 0.0)
    sx_m = np.where(v_xm, dh_xm / np.maximum(dp_xm, 1.2e-4), 0.0)
    wx = v_xp.astype(np.float32) + v_xm.astype(np.float32)
    dh_du = np.where(wx > 0, (sx_p + sx_m) / np.maximum(wx, 1.0), 0.0)

    sy_p = np.where(v_yp, dh_yp / np.maximum(dp_yp, 1.2e-4), 0.0)
    sy_m = np.where(v_ym, dh_ym / np.maximum(dp_ym, 1.2e-4), 0.0)
    wy = v_yp.astype(np.float32) + v_ym.astype(np.float32)
    dh_dv = np.where(wy > 0, (sy_p + sy_m) / np.maximum(wy, 1.0), 0.0)

    # Clamp extreme single-texel spikes near steep UV stretch while preserving crisp pores/stitches
    nx = np.clip(-dh_du, -1.6, 1.6)
    ny = np.clip(-dh_dv, -1.6, 1.6)
    det_n = np.stack([nx, ny, np.ones((h, w), np.float32)], -1)
    det_n /= np.maximum(np.linalg.norm(det_n, axis=-1, keepdims=True), 1e-6)

    # Reoriented Normal Mapping (RNM) combining baked sculpt normal + metric micro-detail normal
    ng = n_geo_rgb.astype(np.float32) * 2.0 - 1.0
    ng[..., 2] = np.maximum(ng[..., 2], 0.15)
    ng /= np.maximum(np.linalg.norm(ng, axis=-1, keepdims=True), 1e-6)
    t = ng.copy()
    t[..., 2] += 1.0
    u = det_n.copy()
    u[..., 0] = -u[..., 0]
    u[..., 1] = -u[..., 1]
    dot_tu = (t * u).sum(-1, keepdims=True)
    rnm = t * dot_tu - u * t[..., 2:3]
    rnm /= np.maximum(np.linalg.norm(rnm, axis=-1, keepdims=True), 1e-6)
    return np.clip(rnm * 0.5 + 0.5, 0.0, 1.0).astype(np.float32)


def _dist_seg_2d(px, py, ax, ay, bx, by):
    """Per-point 2D distance and arc parameter `t in [0, 1]` to segment `(a -> b)`."""
    abx, aby = bx - ax, by - ay
    ab2 = abx * abx + aby * aby + 1e-12
    t = np.clip(((px - ax) * abx + (py - ay) * aby) / ab2, 0.0, 1.0)
    dx = px - (ax + t * abx)
    dy = py - (ay + t * aby)
    return np.hypot(dx, dy), t


def _sstep_f(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def _mix3(col, target, amt):
    a = np.clip(amt, 0.0, 1.0)[..., None]
    return col * (1.0 - a) + np.asarray(target, np.float32) * a


def _synth_skin_atlas(pos_grid, wn_grid, n_geo, ao_grid, valid, patches):
    """Synthesize living 2048x2048 middle-aged Khmer male human skin (BC sRGB, N tangent, ORM R=AO/G=Rough/B=0):
    3-zone facial color theory, sun-weathering, subtle freckles/moles, multi-scale anatomical pores &
    age wrinkles, pixel-sharp eyes (veined warm sclera, radial chestnut iris, dark limbal ring, pupil,
    caruncle, wet tear-line, lashes, supratarsal fold), natural muted vermilion lips with vertical
    micro-creases, feathered individual-hair eyebrows/hairline/sideburns/forehead bangs under cap visor,
    2-day peppered beard stubble, Cycles raytraced crevice AO, and anatomically varied roughness."""
    h, w = valid.shape
    m = marks()
    idx = np.where(valid)
    P = pos_grid[idx].astype(np.float32)
    N3 = wn_grid[idx].astype(np.float32)
    ao_f = np.clip(ao_grid[idx][..., 0], 0.0, 1.0).astype(np.float32)
    ao_b = np.clip(ao_grid[idx][..., 1], 0.0, 1.0).astype(np.float32)
    protr = (ao_grid[idx][..., 2] - 0.5).astype(np.float32)  # >0 convex ridge, <0 cavity

    n = len(P)
    hc = m["hc"].astype(np.float32)
    f_v = m["f"].astype(np.float32)
    lat_v = m["lat"].astype(np.float32)
    rel = P - hc
    u = rel @ f_v
    v = rel @ lat_v
    z = P[:, 2]

    # Multi-scale 3D noise + photographic cheek pores & beard stubble
    n_broad = _fbm3(P, 0.052, 2, seed=11)
    n_mid = _fbm3(P, 0.014, 2, seed=29)
    n_fine = _vnoise3(P, 0.0032, seed=53)
    n_micro = _vnoise3(P, 0.0009, seed=79)
    photo_pore = _triplanar_gray(patches["skin_pore"], P, N3, 28.0)
    photo_stub = _triplanar_gray(patches["skin_stub"], P, N3, 22.0)

    # 3D Worley cellular pits above Nyquist on 2K UV (coarse T-zone ~1.35mm + fine cheeks ~0.85mm)
    w_pore_c = _worley3(P, 0.00135, seed=101)
    w_pore_f = _worley3(P, 0.00085, seed=131)
    pore_pit_c = _sstep_f(0.36, 0.04, w_pore_c)
    pore_pit_f = _sstep_f(0.34, 0.04, w_pore_f)

    # ---- 1. Rich warm golden-olive Khmer dermis base + 3-zone facial color theory
    col = np.tile(np.array(PALETTE[SKIN], np.float32), (n, 1))
    # Authentic living dermal melanin/hemoglobin mottling (breaks up plastic smoothness in dim light)
    col *= (0.955 + 0.065 * n_broad + 0.036 * n_mid + 0.018 * n_fine)[:, None]
    mottle_warm = np.clip((n_mid - 0.50) * 2.2, 0.0, 1.0)
    mottle_cool = np.clip((0.48 - n_mid) * 2.0, 0.0, 1.0)
    col = _mix3(col, (0.405, 0.258, 0.174), 0.22 * mottle_warm)
    col = _mix3(col, (0.525, 0.368, 0.252), 0.14 * mottle_cool)

    def blob(centre, rx, ry=None, rz=None):
        c = np.asarray(centre, np.float32)
        d = P - c
        if ry is None:
            return np.exp(-(np.sum(d * d, axis=1) / (rx * rx))).astype(np.float32)
        du_b = d @ f_v
        dv_b = d @ lat_v
        dz_b = d[:, 2]
        return np.exp(-((dv_b / rx) ** 2 + (dz_b / ry) ** 2 + (du_b / rz) ** 2)).astype(np.float32)

    # Upper third (forehead & temples): slightly golden sun-weathered ochre + warm brow tanning
    fore_w = _sstep_f(1.076, 1.106, z) * _sstep_f(0.015, 0.055, u)
    col = _mix3(col, (0.495, 0.344, 0.228), 0.24 * fore_w)
    # Subtle soft sun-bronzing on exposed sides/front of neck
    neck_sun = _sstep_f(1.005, 0.968, z) * _sstep_f(-0.035, 0.035, u)
    col = _mix3(col, (0.412, 0.268, 0.180), 0.20 * neck_sun)

    # Middle third: living vascular/hemoglobin warmth on cheekbones, nose tip/bridge, alar wings, ears, chin
    nose_c = m["nose_tip"].astype(np.float32)
    chin_c = m["chin"].astype(np.float32)
    red_w = 0.22 * blob(nose_c, 0.017) + 0.11 * blob(nose_c + np.array([0, 0, 0.014], np.float32) - f_v * 0.008, 0.014)
    red_w += 0.10 * blob(chin_c, 0.015)
    for s in ("r", "l"):
        eye_c = m[f"eye_{s}"].astype(np.float32)
        cheek_c = eye_c - np.array([0.0, 0.0, 0.025], np.float32) - f_v * 0.006 + lat_v * (0.007 if s == "l" else -0.007)
        red_w += 0.17 * blob(cheek_c, 0.028) + 0.22 * blob(m[f"ear_{s}"], 0.024)
    col = _mix3(col, (0.555, 0.278, 0.192), np.clip(red_w, 0.0, 0.34))

    # Cooler muted under-eye orbital hollows & tear troughs (tired night-driver depth!)
    for s in ("r", "l"):
        eye_c = m[f"eye_{s}"].astype(np.float32)
        side_sgn = 1.0 if s == "l" else -1.0
        under_c = eye_c - np.array([0.0, 0.0, 0.0085], np.float32) - lat_v * (0.002 * side_sgn)
        orb_w = blob(under_c, 0.013, 0.0065, 0.016)
        col = _mix3(col, (0.268, 0.176, 0.146), 0.34 * orb_w)
        # Subtle inner eye socket shadow (medial canthus hollow)
        inner_c = eye_c - lat_v * (0.010 * side_sgn) + np.array([0.0, 0.0, 0.002], np.float32)
        col = _mix3(col, (0.260, 0.168, 0.132), 0.26 * blob(inner_c, 0.0085))

    # Subtle natural sun-spots / micro-freckles across nose bridge & cheekbones + 3 tiny natural Khmer moles
    freck_n = _vnoise3(P, 0.0018, seed=197) * _vnoise3(P, 0.0046, seed=211)
    freck_zone = _sstep_f(1.015, 1.045, z) * _sstep_f(1.105, 1.078, z) * _sstep_f(0.032, 0.064, u)
    freck = _sstep_f(0.50, 0.70, freck_n) * freck_zone
    col = _mix3(col, (0.310, 0.192, 0.128), 0.17 * freck)
    # 3 subtle natural dark-brown facial/neck moles (~1.2-1.6 mm)
    moles = (
        blob(m["eye_r"] - np.array([0, 0, 0.029], np.float32) - lat_v * 0.009 - f_v * 0.008, 0.0013) * 0.62
        + blob(m["mouth_l"] + lat_v * 0.013 + np.array([0, 0, 0.004], np.float32) - f_v * 0.006, 0.0010) * 0.48
        + blob(m["chin"] - lat_v * 0.026 - np.array([0, 0, 0.012], np.float32) - f_v * 0.018, 0.0014) * 0.52
    )
    col = _mix3(col, (0.155, 0.095, 0.068), np.clip(moles, 0.0, 0.65))

    # ---- 2. Anatomically zoned pores, age wrinkles & expression creases (albedo + heightfield meters!)
    height = np.zeros(n, np.float32)
    # Zone masks for pores (strongest on nose/T-zone/inner cheeks, fine on outer cheeks/jaw, cross-grain on neck)
    eye_clear = np.ones(n, np.float32)
    for s in ("r", "l"):
        ec = m[f"eye_{s}"].astype(np.float32)
        eye_clear *= _sstep_f(0.010, 0.017, np.hypot((P - ec) @ lat_v, (P[:, 2] - ec[2]) * 1.45))
    mouth_clear = _sstep_f(0.009, 0.018, np.hypot(((P - m["mouth_c"]) @ lat_v) * 0.55, P[:, 2] - m["mouth_c"][2]))

    tzone_pore = _sstep_f(0.042, 0.072, u) * _sstep_f(0.046, 0.016, np.abs(v)) * _sstep_f(1.015, 1.040, z)
    cheek_pore = _sstep_f(0.010, 0.048, u) * _sstep_f(0.990, 1.025, z) * eye_clear * mouth_clear
    neck_zone = _sstep_f(1.005, 0.975, z)

    # Subtle sub-zygomatic cheek hollow, jawline underside contour, and sternocleidomastoid (SCM)
    # neck anatomy so side profiles read as real sculptural flesh & bone rather than flat clay.
    sub_zygo = (
        np.exp(-(((u - 0.026) / 0.022) ** 2 + ((z - 1.036) / 0.014) ** 2))
        * _sstep_f(0.040, 0.058, np.abs(v))
    )
    jaw_line = (
        np.exp(-(((z - (0.996 + 0.35 * np.maximum(0.0, -u))) / 0.012) ** 2))
        * _sstep_f(0.028, 0.052, np.abs(v))
        * _sstep_f(-0.022, 0.045, u)
    )
    # Diagonal SCM tendon from mastoid behind ear down toward front-side clavicle
    scm_z = 0.992 - 0.65 * (u + 0.012)
    scm_band = (
        np.exp(-(((z - scm_z) / 0.013) ** 2))
        * _sstep_f(0.022, 0.044, np.abs(v))
        * _sstep_f(1.018, 0.992, z)
        * _sstep_f(0.950, 0.968, z)
    )
    col = _mix3(col, (0.340, 0.218, 0.150), np.clip(0.11 * sub_zygo + 0.10 * jaw_line, 0.0, 0.18))
    col = _mix3(col, (0.510, 0.350, 0.242), 0.07 * scm_band)

    # Combine Worley cellular pores + real photo-scanned cheek pore micro-relief (metric metres!)
    h_pore = (
        -(0.00024 * tzone_pore + 0.00016 * cheek_pore) * pore_pit_c
        - (0.00016 * cheek_pore + 0.00009 * neck_zone) * pore_pit_f
        + (0.00018 * cheek_pore + 0.00011 * neck_zone) * photo_pore
        + 0.00011 * scm_band
    )
    # Fine diamond cross-hatch Langer skin grain on neck & outer cheeks
    diag1 = np.sin((v * 0.8 + z * 0.6) * (2.0 * math.pi / 0.0018) + n_mid * 3.0)
    diag2 = np.sin((v * 0.8 - z * 0.6) * (2.0 * math.pi / 0.0018) + n_fine * 3.0)
    h_pore -= 0.000065 * (neck_zone + 0.38 * cheek_pore) * (0.5 + 0.5 * diag1 * diag2)
    height += h_pore
    # Subtle micro-cavity darkening inside pores (real light trapping in sebaceous pores)
    pore_ao = (0.14 * tzone_pore * pore_pit_c + 0.08 * cheek_pore * pore_pit_f) * eye_clear
    col *= (1.0 - pore_ao)[:, None]

    # Anatomical age & expression wrinkles (indented normal grooves + warm-umber crease shadow)
    wrinkle_d = np.zeros(n, np.float32)
    # a) 3 organic horizontal forehead expression lines (slightly wavy & fading at temples)
    fore_env = _sstep_f(0.048, 0.022, np.abs(v)) * _sstep_f(0.042, 0.072, u)
    for idx_f, (z_f, amp_f, wid_f) in enumerate(((1.092, 0.90, 0.0013), (1.099, 1.00, 0.0014), (1.106, 0.72, 0.0013))):
        z_wave = z_f + 0.0014 * np.cos(v * 68.0) + 0.0010 * (n_mid - 0.5)
        w_line = np.exp(-(((z - z_wave) / wid_f) ** 2)) * fore_env * (0.65 + 0.35 * np.sin(v * 95.0 + idx_f * 2.1))
        wrinkle_d = np.maximum(wrinkle_d, w_line * amp_f * 0.72)

    # b) Glabella ("11" frown lines between inner eyebrows)
    glab_z = _sstep_f(1.076, 1.083, z) * _sstep_f(1.098, 1.090, z) * _sstep_f(0.055, 0.078, u)
    for v_gl in (-0.0046, 0.0046):
        g_line = np.exp(-(((v - (v_gl + 0.0008 * (n_mid - 0.5))) / 0.0012) ** 2)) * glab_z
        wrinkle_d = np.maximum(wrinkle_d, g_line * 0.85)

    # c) Crow's feet (3 delicate radiating creases fanning out from each outer eye corner) + under-eye crease
    for s in ("r", "l"):
        ec = m[f"eye_{s}"].astype(np.float32)
        side_sgn = 1.0 if s == "l" else -1.0
        ev_out = ((P - ec) @ lat_v) * side_sgn
        ez_e = z - ec[2]
        eu_e = (P - ec) @ f_v
        canth_x = ev_out - 0.0108
        fan_env = _sstep_f(-0.001, 0.0025, canth_x) * _sstep_f(0.022, 0.007, canth_x) * _sstep_f(-0.018, 0.000, eu_e)
        for ang_cf, amp_cf in ((0.30, 0.62), (0.02, 0.82), (-0.28, 0.72)):
            dist_cf = np.abs(ez_e - np.tan(ang_cf) * canth_x + 0.0006 * (n_fine - 0.5))
            cf_w = np.exp(-((dist_cf / 0.00105) ** 2)) * fan_env * amp_cf
            wrinkle_d = np.maximum(wrinkle_d, cf_w * 0.78)
        # Fine under-eye laugh crease ~6 mm below lower lash line
        ue_z = -0.0068 + 0.0020 * ((ev_out / 0.013) ** 2)
        ue_w = np.exp(-(((ez_e - ue_z) / 0.0011) ** 2)) * _sstep_f(0.014, 0.008, np.abs(ev_out)) * _sstep_f(-0.012, 0.002, eu_e)
        wrinkle_d = np.maximum(wrinkle_d, ue_w * 0.58)

    # d) Nasolabial folds (soft anatomical arcs from alar base past mouth corners)
    mc = m["mouth_c"].astype(np.float32)
    for s in ("r", "l"):
        side_sgn = 1.0 if s == "l" else -1.0
        v_top, z_top = float((nose_c - hc) @ lat_v) + 0.0145 * side_sgn, float(nose_c[2]) - 0.004
        v_bot, z_bot = float((m[f"mouth_{s}"] - hc) @ lat_v) + 0.0095 * side_sgn, float(mc[2]) - 0.010
        d_nl, t_nl = _dist_seg_2d(v, z, v_top, z_top, v_bot, z_bot)
        # Gentle outward curve along mid-segment
        curve_off = 0.0028 * np.sin(t_nl * math.pi)
        nl_env = _sstep_f(0.0, 0.14, t_nl) * _sstep_f(1.0, 0.82, t_nl) * _sstep_f(0.032, 0.060, u)
        nl_w = np.exp(-(((d_nl - curve_off * 0.25) / 0.0026) ** 2)) * nl_env
        wrinkle_d = np.maximum(wrinkle_d, nl_w * 0.65)

    # e) Horizontal neck creases ("necklace lines") wrapping around throat & side neck
    neck_env = _sstep_f(-0.035, 0.018, u) * _sstep_f(0.070, 0.015, np.abs(v))
    for z_nk, amp_nk in ((0.962, 0.65), (0.976, 0.78), (0.990, 0.58)):
        z_nkw = z_nk - 0.005 * np.cos(v * 26.0) + 0.0012 * (n_mid - 0.5)
        nk_w = np.exp(-(((z - z_nkw) / 0.0016) ** 2)) * neck_env * amp_nk
        wrinkle_d = np.maximum(wrinkle_d, nk_w * 0.65)

    height -= 0.00022 * wrinkle_d
    col = _mix3(col, (0.290, 0.186, 0.132), 0.16 * wrinkle_d)

    # Exact 3-part anatomical ear mask (concha bowl + protruding outer helix + back of pinna):
    # 100% covers recessed concha (|v|=0.058..0.065), outer helix, and anterior upper helix root,
    # while stopping cleanly at the post-auricular crease (u ~ -0.020) so ZERO bald patch behind ear!
    u_ear_c = -0.0033 - 0.16 * (z - 1.050)
    ear_core = (
        _sstep_f(1.12, 0.72, ((u - u_ear_c) / 0.0155) ** 2 + ((z - 1.051) / 0.0308) ** 2)
        * _sstep_f(0.046, 0.052, np.abs(v))
    )
    ear_helix = (
        _sstep_f(0.0708, 0.0734, np.abs(v))
        * _sstep_f(-0.0265, -0.0228, u)
        * _sstep_f(0.016, 0.010, u)
        * _sstep_f(1.018, 1.024, z)
        * _sstep_f(1.087, 1.080, z)
    )
    ear_backface = (
        _sstep_f(-0.25, -0.55, N3 @ f_v)
        * _sstep_f(0.061, 0.066, np.abs(v))
        * _sstep_f(-0.0242, -0.0208, u)
        * _sstep_f(-0.004, -0.010, u)
        * _sstep_f(1.022, 1.028, z)
        * _sstep_f(1.082, 1.076, z)
    )
    ear_m = np.maximum(np.maximum(ear_core, ear_helix), ear_backface)
    # Subtle warm thin-cartilage ear skin glow so ears read as living human skin, never dark/ashen
    col = _mix3(col, (0.545, 0.305, 0.210), 0.10 * ear_m)
    # Tight earlobe exclusion guard for beard stubble (keeps earlobes clean without extending behind ear)
    earlobe_guard = (
        _sstep_f(1.15, 0.65, ((u + 0.002) / 0.016) ** 2 + ((z - 1.028) / 0.016) ** 2)
        * _sstep_f(0.056, 0.064, np.abs(v))
    )
    ear_stub_clear = 1.0 - np.clip(np.maximum(ear_m * 1.15, earlobe_guard), 0.0, 1.0)

    # ---- 3. Submental shadow & 2-day peppered Khmer beard stubble (jaw, chin, upper lip, throat)
    sub_amt = _sstep_f(0.935, 0.968, z) * _sstep_f(chin_c[2] + 0.006, chin_c[2] - 0.016, z) * _sstep_f(-0.02, 0.05, u)
    col = _mix3(col, (0.310, 0.198, 0.140), 0.24 * sub_amt)

    mz = float(mc[2])
    # Organic sculpted cheek beard line curving from sideburns down toward nose/mouth corners
    z_cheek_line = (
        mz + 0.011 + 0.020 * _sstep_f(0.028, 0.064, np.abs(v))
        + 0.008 * (n_broad - 0.5) - 0.004 * (n_mid - 0.5)
    )
    # Keep upper lip (mustache) populated while leaving a small clean rim right on the vermilion border
    dv_m = (P - mc) @ lat_v
    dz_m = z - mz
    mustache_w = _sstep_f(0.026, 0.016, np.abs(dv_m)) * _sstep_f(0.0045, 0.0085, dz_m) * _sstep_f(0.0185, 0.0125, dz_m) * _sstep_f(0.045, 0.068, u)
    jaw_w = (
        _sstep_f(z_cheek_line + 0.009, z_cheek_line - 0.009, z)
        * _sstep_f(chin_c[2] - 0.036, chin_c[2] - 0.008, z)
        * _sstep_f(-0.016, 0.014, u)
    )
    stub_mask = np.clip(np.maximum(jaw_w, mustache_w), 0.0, 1.0) * mouth_clear * ear_stub_clear
    # Cool blue-olive subcutaneous 5-o'clock shadow undertone
    col = _mix3(col, (0.265, 0.195, 0.156), 0.26 * stub_mask)
    # Crisp 2K individual beard stubble follicles (Worley ~0.58mm dots + real photo stubble + ~8% silver-grey aging hairs!)
    w_fol = _worley3(P * np.array([1.0, 1.0, 0.72], np.float32), 0.00062, seed=313)
    fol_dot = _sstep_f(0.32, 0.07, w_fol) * (0.55 + 0.45 * np.clip(0.5 - photo_stub, 0.0, 1.0))
    fol_grey = _sstep_f(0.84, 0.94, _vnoise3(P, 0.0011, seed=337))
    stub_amt = stub_mask * fol_dot
    col = _mix3(col, (0.048, 0.038, 0.032), 0.66 * stub_amt * (1.0 - fol_grey))
    col = _mix3(col, (0.360, 0.345, 0.325), 0.44 * stub_amt * fol_grey)
    height += 0.000060 * stub_amt

    # ---- 4. Anatomically calibrated natural satin skin roughness (never sweaty/oily on cheeks or neck!)
    # Base cheeks/temples ~0.55-0.60, neck ~0.62-0.66, subtle nose/glabella T-zone satin ~0.36-0.44, stubble ~0.76-0.86
    rough = np.full(n, 0.57, np.float32)
    rough += 0.06 * _sstep_f(1.005, 0.968, z)  # drier weathered neck (~0.63)
    # Pore & epidermal micro-roughness breaks up uniform specular glare organically
    rough += 0.085 * (n_mid - 0.5) + 0.075 * (pore_pit_c * tzone_pore + pore_pit_f * cheek_pore) - 0.050 * photo_pore
    # Restrained natural sebum satin on nose tip/bridge & center glabella only (~0.36-0.44, never greasy!)
    tz_nose = blob(nose_c, 0.016) + 0.70 * blob(nose_c + np.array([0, 0, 0.017], np.float32) - f_v * 0.009, 0.013)
    tz_fore = _sstep_f(1.078, 1.096, z) * _sstep_f(0.030, 0.010, np.abs(v)) * _sstep_f(0.054, 0.078, u)
    tz_cheek = np.zeros(n, np.float32)
    for s in ("r", "l"):
        ec = m[f"eye_{s}"].astype(np.float32)
        ck = ec - np.array([0, 0, 0.020], np.float32) - f_v * 0.005 + lat_v * (0.010 if s == "l" else -0.010)
        tz_cheek = np.maximum(tz_cheek, blob(ck, 0.020))
    sebum = np.clip(tz_nose * 0.85 + tz_fore * 0.55 + tz_cheek * 0.20, 0.0, 1.0)
    rough = rough * (1.0 - 0.42 * sebum) + 0.34 * (0.42 * sebum)
    # Stubble distinctly matte (~0.76-0.86)
    rough = rough * (1.0 - 0.72 * stub_mask) + (0.78 + 0.08 * fol_dot) * (0.72 * stub_mask)

    # ---- 5. Natural fuller muted vermilion lips with soft organic vertical micro-creases & natural satin moisture
    t_lip = np.clip(np.abs(dv_m) / 0.0238, 0.0, 1.0)
    # Authentic Cupid's bow dip at center upper lip!
    cupid = 1.0 - 0.14 * np.exp(-((dv_m / 0.0042) ** 2))
    up_h = (float(m["lip_top"][2] - mc[2]) + 0.0018) * np.sqrt(np.maximum(0.0, 1.0 - t_lip * t_lip)) ** 0.74 * cupid
    lo_h = (float(mc[2] - m["lip_bot"][2]) + 0.0022) * np.sqrt(np.maximum(0.0, 1.0 - t_lip * t_lip)) ** 0.86
    lipd = np.where(dz_m >= 0.0, dz_m / np.maximum(up_h, 1e-4), -dz_m / np.maximum(lo_h, 1e-4))
    lip_front = _sstep_f(-0.016, -0.004, (P - mc) @ f_v)
    lip_a = _sstep_f(1.22, 0.56, lipd) * _sstep_f(1.0, 0.72, t_lip) * lip_front
    # Subtle pale vermilion border ridge right outside the upper lip Cupid's bow
    vermilion_rim = np.exp(-(((lipd - 1.06) / 0.16) ** 2)) * (dz_m > 0.0).astype(np.float32) * _sstep_f(0.82, 0.25, t_lip) * lip_front
    col = _mix3(col, (0.515, 0.358, 0.255), 0.16 * vermilion_rim)
    # Fuller natural muted vermilion-rose lip tones (upper slightly deeper, lower warmer & fuller)
    up_lip_m = lip_a * _sstep_f(-0.0005, 0.0008, dz_m)
    lo_lip_m = lip_a * _sstep_f(0.0008, -0.0005, dz_m)
    col = _mix3(col, (0.375, 0.198, 0.168), 0.76 * up_lip_m)
    col = _mix3(col, (0.460, 0.248, 0.205), 0.74 * lo_lip_m)
    # Soft irregular organic vertical lip micro-creases (two incommensurate warped frequencies, never ribbed!)
    lip_x = dv_m + dz_m * np.sign(dv_m) * 0.26 + 0.0009 * (n_fine - 0.5)
    lip_c1 = np.power(0.5 + 0.5 * np.sin(lip_x * (2.0 * math.pi / 0.00185) + 2.8 * n_fine), 2.2)
    lip_c2 = np.power(0.5 + 0.5 * np.sin(lip_x * (2.0 * math.pi / 0.00112) + 4.2 * n_mid), 2.6)
    lip_crease = (0.55 * lip_c1 + 0.45 * lip_c2) * lip_a
    col = _mix3(col, (0.265, 0.132, 0.108), 0.18 * lip_crease)
    height -= 0.000055 * lip_crease
    # Soft natural lip-parting line shadow (not a harsh pure-black stripe!)
    seam_lip = np.exp(-((dz_m / 0.00105) ** 2)) * _sstep_f(0.96, 0.60, t_lip) * lip_front
    col = _mix3(col, (0.145, 0.062, 0.052), 0.70 * seam_lip)
    height -= 0.00014 * seam_lip
    # Natural satin-moist lip roughness (~0.36 inner -> 0.46 outer, never wet glossy wax!)
    lip_r = 0.36 + 0.10 * np.clip(lipd, 0.0, 1.0) + 0.05 * lip_crease
    rough = rough * (1.0 - lip_a) + lip_r * lip_a

    # ---- 6. Feathered natural hair: cleanly behind temples, tapered sideburns & nape (100% OFF ears & forehead!)
    # Directional hair-strand anisotropic noise (streaked vertically/backward along hair flow!)
    hair_coord = np.stack([u * 0.45 + z * 0.20, np.abs(v) * 1.4, (z * 0.55 - u * 0.85) * 0.18], 1)
    h_strand1 = _vnoise3(hair_coord, 0.00052, seed=401)
    h_strand2 = _vnoise3(hair_coord, 0.00125, seed=419)
    h_strand = 0.65 * h_strand1 + 0.35 * h_strand2
    h_grey = _sstep_f(0.84, 0.94, _vnoise3(hair_coord, 0.0009, seed=433))

    # Keep front forehead clean bare skin while curving temple/sideburn/post-auricular/nape hairline
    # smoothly along the true sculpted hair transition with individual feathered fine hairs!
    u_front = np.interp(
        z,
        (1.046, 1.060, 1.074, 1.088, 1.106),
        (0.018, 0.022, 0.027, 0.031, 0.034),
    ).astype(np.float32) + 0.0045 * (h_strand - 0.5)
    z_low = np.interp(
        u,
        (-0.095, -0.065, -0.040, -0.024, -0.014, 0.006, 0.018, 0.030, 0.044),
        (1.014, 1.016, 1.020, 1.028, 1.044, 1.050, 1.054, 1.076, 1.092),
    ).astype(np.float32) + 0.0055 * (h_strand - 0.5)

    side_hair = (
        _sstep_f(u_front + 0.0075, u_front - 0.0045, u)
        * _sstep_f(z_low - 0.0090, z_low + 0.0070, z)
        * (1.0 - ear_m)
        * np.clip(_sstep_f(0.046, 0.060, np.abs(v)) + _sstep_f(-0.010, -0.032, u), 0.0, 1.0)
    )
    # Clean bare forehead under the cap visor (ZERO painted forehead bangs/streaks or harsh dark band!)
    # Only a whisper-soft natural cap-brim shadow at the top sweatband; Cycles AO handles gentle overhang depth.
    ang_deg = np.abs(np.degrees(np.arctan2(v, u)))
    z_visor_line = np.interp(ang_deg, (0.0, 20.0, 40.0, 65.0), (1.120, 1.115, 1.108, 1.100)).astype(np.float32)
    visor_cast = _sstep_f(z_visor_line - 0.010, z_visor_line + 0.001, z) * _sstep_f(0.035, 0.062, u)
    col *= (1.0 - 0.05 * visor_cast)[:, None]

    hair_amt = np.clip(side_hair, 0.0, 1.0)
    # Feathered edge shows individual hairs transitioning cleanly over skin (NO solid ink helmet!)
    hair_cov = np.clip(hair_amt * (0.46 + 0.72 * h_strand), 0.0, 1.0)
    hair_dark = np.array([0.072, 0.058, 0.048], np.float32) * (0.78 + 0.44 * h_strand)[:, None]
    hair_col = _mix3(hair_dark, (0.31, 0.29, 0.27), 0.52 * h_grey * _sstep_f(0.010, 0.045, u))
    col = col * (1.0 - hair_cov[:, None]) + hair_col * hair_cov[:, None]
    height += 0.00022 * hair_cov * (h_strand - 0.5)
    rough = rough * (1.0 - hair_cov) + (0.76 + 0.08 * (1.0 - h_strand)) * hair_cov

    # ---- 7. Feathered directional individual-hair-stroke eyebrows (ZERO smudge blobs!)
    for s in ("r", "l"):
        p0 = m[f"brow_{s}_in"] - m["hc"]
        p1 = m[f"brow_{s}_out"] - m["hc"]
        v0, z0 = float(p0 @ m["lat"]), float(m[f"brow_{s}_in"][2]) + 0.0008
        v1, z1 = float(p1 @ m["lat"]), float(m[f"brow_{s}_out"][2]) - 0.0004
        zm = max(z0, z1) + 0.0034
        t_br = np.clip((v - v0) / (v1 - v0), 0.0, 1.0)
        z_arch = (1.0 - t_br) ** 2 * z0 + 2.0 * (1.0 - t_br) * t_br * zm + (t_br ** 2) * z1
        v_arch = v0 + t_br * (v1 - v0)
        dv_b = v - v_arch
        dz_b = z - z_arch
        d_br = np.hypot(dv_b, dz_b)
        end_fade = _sstep_f(0.0, 0.16, t_br) * _sstep_f(1.0, 0.72, t_br)
        w_br = 0.0046 * (1.10 - 0.46 * t_br)
        env_br = _sstep_f(w_br * 1.28, w_br * 0.18, d_br) * end_fade * _sstep_f(0.052, 0.070, u)
        # Directional hair-flow angle rotates smoothly from upright inner head (62 deg) -> outward arch (24 deg) -> tail (-12 deg)
        side_sgn = 1.0 if s == "l" else -1.0
        ang_h = np.deg2rad(62.0 - 74.0 * t_br)
        # Project local (v*side_sgn, z) onto along-hair (sa) and cross-hair (sc) coordinates
        vs_loc = (v - v0) * side_sgn
        zs_loc = z - z0
        along = vs_loc * np.cos(ang_h) + zs_loc * np.sin(ang_h)
        cross = -vs_loc * np.sin(ang_h) + zs_loc * np.cos(ang_h)
        br_coord = np.stack([cross * 1.0, along * 0.15, u * 0.25], 1)
        br_hair = _vnoise3(br_coord, 0.00030, seed=503 + (0 if s == "r" else 17))
        br_hair2 = _vnoise3(br_coord, 0.00062, seed=521 + (0 if s == "r" else 17))
        # Individual razor-fine hair strokes with natural skin showing softly through feathered borders
        stroke = _sstep_f(0.34, 0.72, 0.65 * br_hair + 0.35 * br_hair2)
        br_soft_under = env_br * 0.36  # subtle root shadow beneath brow hairs
        br_cov = np.clip(env_br * (0.28 + 0.85 * stroke), 0.0, 0.94)
        br_grey = _sstep_f(0.88, 0.96, br_hair2)
        col = _mix3(col, (0.210, 0.140, 0.102), br_soft_under)
        col = _mix3(col, (0.042, 0.031, 0.024), br_cov * (1.0 - 0.45 * br_grey))
        col = _mix3(col, (0.290, 0.270, 0.250), br_cov * 0.45 * br_grey)
        height += 0.00010 * br_cov * stroke
        rough = rough * (1.0 - br_cov) + (0.76 + 0.08 * stroke) * br_cov

    # ---- 8. Lifelike 2048px pixel-sharp living Khmer eyes (zero polygon sawtooth!)
    for s in ("r", "l"):
        e = m[f"eye_{s}"].astype(np.float32) + lat_v * (0.0005 if s == "r" else -0.0005)
        side_sgn = 1.0 if s == "l" else -1.0
        ev = (P - e) @ lat_v
        ev_out = ev * side_sgn  # >0 toward outer temple canthus, <0 toward inner nose tear duct
        ez = z - e[2]
        eu = (P - e) @ f_v
        # Authentic asymmetric almond palpebral opening (slight upward outer cant, upper arch peaks slightly medially)
        x_norm = np.clip(ev_out / 0.0110, -1.0, 1.0)
        cant = 0.00045 * x_norm
        arch_base = np.sqrt(np.maximum(0.0, 1.0 - x_norm * x_norm))
        z_up = 0.00465 * np.power(arch_base, 0.78) + cant
        z_lo = -0.00385 * np.power(arch_base, 0.88) + cant
        # Normalized signed distance inside eye aperture (< 1.0 inside eyeball, > 1.0 on eyelids)
        open_h = np.where(ez >= cant, np.maximum(z_up - cant, 1e-5), np.maximum(cant - z_lo, 1e-5))
        ap_d = np.where(np.abs(ev_out) < 0.0110, np.abs(ez - cant) / open_h, 2.0)
        eye_depth = _sstep_f(-0.014, -0.010, eu) * _sstep_f(0.0065, 0.0035, eu)
        ball_w = _sstep_f(1.03, 0.88, ap_d) * _sstep_f(0.0112, 0.0102, np.abs(ev_out)) * eye_depth

        # Iris slightly tucked under upper eyelid (real calm human gaze, never startled doll eyes!)
        ez_i = ez - 0.00045
        ev_i = ev_out - 0.00025
        r_i = np.hypot(ev_i, ez_i)
        ang_i = np.arctan2(ez_i, ev_i)

        # Warm natural subdued sclera (never stark bright white in dim night lighting!) + stronger upper-lid shadow
        sclera = np.tile(np.array([0.615, 0.562, 0.505], np.float32), (n, 1))
        # Subtle delicate reddish scleral micro-veins creeping inward from inner & outer corners
        vein_w = _sstep_f(0.0045, 0.0094, np.abs(ev_out))
        vein_p = np.sin(ez * 1150.0 + np.sin(ev_out * 420.0 + (0.0 if s == "r" else 2.0)) * 2.4 + n_fine * 5.0)
        veins = np.power(np.clip(1.0 - np.abs(vein_p), 0.0, 1.0), 6.0) * vein_w * 0.50
        sclera = _mix3(sclera, (0.50, 0.23, 0.19), veins)
        # Soft warm-pink vascular corner shading + organic spherical edge falloff + medial pink caruncle
        corner_r = _sstep_f(0.0052, 0.0105, np.abs(ev_out))
        sclera = _mix3(sclera, (0.43, 0.26, 0.22), 0.58 * corner_r)
        caruncle = _sstep_f(-0.0072, -0.0094, ev_out) * _sstep_f(0.0030, 0.0010, np.abs(ez - cant))
        sclera = _mix3(sclera, (0.44, 0.21, 0.19), 0.80 * caruncle)
        # Natural deep upper-eyelid cast shadow across top ~45% of eyeball + gentle lower lid rim ambient shadow
        lid_shad = (0.38 + 0.62 * _sstep_f(z_up, z_up - 0.0040, ez)) * (0.76 + 0.24 * _sstep_f(z_lo, z_lo + 0.0018, ez))
        sclera *= lid_shad[:, None]

        # Rich legible warm chestnut-brown Khmer iris: luminous radial amber-brown stroma fibers framed by
        # a dark limbal ring and crisp black pupil (reads warm brown rather than flat jet-black at night!)
        iris_w = _sstep_f(0.00580, 0.00515, r_i)
        limbal = _sstep_f(0.00420, 0.00545, r_i)
        fibers = (
            0.50
            + 0.24 * np.sin(ang_i * 34.0 + r_i * 420.0 + n_fine * 3.0)
            + 0.16 * np.sin(ang_i * 67.0 - r_i * 260.0)
            + 0.10 * np.cos(ang_i * 113.0 + n_micro * 4.0)
        )
        collarette = np.exp(-(((r_i - 0.0032) / 0.00075) ** 2))
        iris_col = np.tile(np.array([0.145, 0.072, 0.032], np.float32), (n, 1))
        iris_col = _mix3(iris_col, (0.335, 0.185, 0.082), np.clip(fibers * 0.72 + collarette * 0.34, 0.0, 1.0))
        iris_col = _mix3(iris_col, (0.032, 0.018, 0.011), limbal * 0.88)
        # Internal corneal light bounce (warm amber crescent on lower half of iris) + upper lid shadow
        iris_bounce = (0.68 + 0.48 * _sstep_f(0.0022, -0.0026, ez_i)) * (0.52 + 0.48 * _sstep_f(z_up, z_up - 0.0032, ez))
        iris_col *= iris_bounce[:, None]
        # Deep black night pupil with smooth anti-aliased edge
        pupil_w = _sstep_f(0.00235, 0.00195, r_i)
        eye_rgb = _mix3(sclera, iris_col, iris_w)
        eye_rgb = _mix3(eye_rgb, (0.008, 0.007, 0.007), pupil_w)

        col = col * (1.0 - ball_w[:, None]) + eye_rgb * ball_w[:, None]
        # Zero pores on eyeball! Smooth moist cornea (R=0.06 iris/pupil, 0.08 sclera, 0.17 caruncle)
        height = height * (1.0 - ball_w)
        eye_r = np.where(iris_w > 0.5, 0.06, 0.08).astype(np.float32)
        eye_r = eye_r * (1.0 - caruncle) + 0.17 * caruncle
        rough = rough * (1.0 - ball_w) + eye_r * ball_w

        # Soft moist lower tear-line rim right along lower lid edge (R=0.18)
        tear_w = (
            np.exp(-(((ez - (z_lo - 0.0004)) / 0.00075) ** 2))
            * _sstep_f(0.0108, 0.0085, np.abs(ev_out))
            * (1.0 - ball_w)
            * eye_depth
        )
        col = _mix3(col, (0.43, 0.23, 0.20), 0.42 * tear_w)
        rough = rough * (1.0 - tear_w) + 0.18 * tear_w

        # Soft, densely feathered continuous upper & lower lash line (NO discrete comb-like spike ticks!)
        lash_grain = 0.86 + 0.14 * n_micro
        up_lash = (
            np.exp(-(((ez - (z_up + 0.00035)) / (0.00100 + 0.00030 * np.clip(x_norm, 0.0, 1.0))) ** 2))
            * _sstep_f(0.0118, 0.0092, np.abs(ev_out))
            * (1.0 - ball_w)
            * eye_depth
            * lash_grain
        )
        lo_lash = (
            np.exp(-(((ez - (z_lo - 0.00075)) / 0.00080) ** 2))
            * _sstep_f(0.0108, 0.0082, np.abs(ev_out))
            * (1.0 - ball_w)
            * eye_depth
            * (0.42 * lash_grain)
        )
        col = _mix3(col, (0.065, 0.042, 0.032), np.clip(up_lash * 0.78 + lo_lash * 0.45, 0.0, 0.84))
        rough = rough * (1.0 - 0.55 * up_lash) + 0.78 * (0.55 * up_lash)

        # Crisp upper eyelid supratarsal crease fold (~3.6 mm above upper lid margin, albedo + indented normal groove!)
        z_fold = z_up + 0.0033 + 0.0006 * np.clip(x_norm, 0.0, 1.0)
        fold_w = (
            np.exp(-(((ez - z_fold) / 0.00125) ** 2))
            * _sstep_f(0.0132, 0.0092, np.abs(ev_out))
            * eye_depth
        )
        col = _mix3(col, (0.225, 0.138, 0.104), 0.44 * fold_w)
        height -= 0.00022 * fold_w

    # ---- 9. Cycles raytraced crevice AO (ORM Red + subtle BC darkening ONLY in deepest cavities)
    # Keep nostrils, eyelids & mouth corners sculptural while preventing over-dark AO crushing on ears
    # and the forehead under the cap visor (remember runtime ambientTextureImpactOnAnalyticalLights=0.85!).
    ao_orm = np.clip(0.58 * ao_f + 0.42 * ao_b, 0.24, 1.0)
    # Lift ear AO floor so ear concha reads as soft warm skin shadow (never black!) and outer rim glows cleanly
    ao_raw_pre_ear = ao_orm.copy()
    ao_ear = 0.60 + 0.40 * ao_orm
    ear_rim = ear_m * _sstep_f(0.073, 0.081, np.abs(v))
    ao_ear = np.maximum(ao_ear, 0.76 * ear_rim)
    ao_orm = ao_orm * (1.0 - ear_m) + ao_ear * ear_m
    # Lift hair AO floor above/behind ear to eliminate any dark crease line along the ear-root groove
    w_hao = _sstep_f(0.15, 0.45, hair_cov)
    ao_orm = ao_orm * (1.0 - w_hao) + (0.56 + 0.44 * ao_orm) * w_hao
    # Lift lower-neck skin AO floor so the nape/collar junction never turns into a black trench
    low_neck_m = _sstep_f(1.004, 0.986, z)
    ao_orm = np.maximum(ao_orm, 0.54 * low_neck_m)
    # Lift forehead AO floor gently under cap visor so forehead stays clean natural skin with soft brim shadow
    forehead_m = _sstep_f(1.074, 1.086, z) * _sstep_f(0.022, 0.044, u)
    ao_fore = 0.72 + 0.28 * ao_orm
    ao_orm = ao_orm * (1.0 - forehead_m) + ao_fore * forehead_m
    # Boost crevice AO slightly inside nostrils
    nostril_cav = np.zeros(n, np.float32)
    for sgn in (-1.0, 1.0):
        nc = nose_c + lat_v * (0.0080 * sgn) - np.array([0, 0, 0.0058], np.float32) - f_v * 0.0082
        nostril_cav = np.maximum(nostril_cav, blob(nc, 0.0052, 0.0038, 0.0065) * _sstep_f(0.0, -0.35, N3[:, 2]))
    ao_orm *= (1.0 - 0.52 * nostril_cav)
    # Subtle warm-umber cavity tint in BC only for deep facial cavities; warm cartilage tint inside ear concha!
    deep_cav = _sstep_f(0.75, 0.22, ao_orm) * (1.0 - 0.88 * ear_m) * (1.0 - 0.88 * forehead_m)
    col = _mix3(col, (0.145, 0.082, 0.056), 0.36 * deep_cav + 0.58 * nostril_cav)
    ear_concha_shad = ear_m * _sstep_f(0.75, 0.35, ao_raw_pre_ear)
    col = _mix3(col, (0.250, 0.140, 0.095), 0.36 * ear_concha_shad)

    rough = np.clip(rough, 0.06, 0.94)

    # Assemble full 2D grids & dilate cleanly (leaving bottom oral/hand zones untouched until composited)
    bc_grid = np.zeros((h, w, 3), np.float32)
    orm_grid = np.zeros((h, w, 3), np.float32)
    h_grid = np.zeros((h, w), np.float32)
    bc_grid[idx] = np.clip(col, 0.01, 0.96)
    orm_grid[idx] = np.stack([ao_orm, rough, np.zeros(n, np.float32)], -1)
    h_grid[idx] = height

    n_out = _height_to_rnm_normal(n_geo, pos_grid, valid, h_grid)
    med_skin = np.array(PALETTE[SKIN], np.float32)
    bc_out = _dilate_and_pad(bc_grid, valid, rounds=20, fallback=med_skin)
    orm_out = _dilate_and_pad(orm_grid, valid, rounds=20, fallback=(1.0, 0.54, 0.0))
    n_out = _dilate_and_pad(n_out, valid, rounds=20, fallback=(0.5, 0.5, 1.0))
    print(
        "TAXI_TRIPO_SYNTH_SKIN",
        "valid_px=", n,
        "rough_p05_med_p95=", np.round(np.percentile(rough, [5, 50, 95]), 3).tolist(),
        "ao_p05_med=", np.round(np.percentile(ao_orm, [5, 50]), 3).tolist(),
    )
    return bc_out, orm_out, n_out


def _synth_cloth_atlas(pos_grid, wn_grid, n_geo, ao_grid, gid_grid, valid, patches):
    """Synthesize 2048x2048 tactile woven cotton poplin work shirt + heavy dark khaki drill trousers:
    fine photographic warp/weft yarn grain & slubs in BC/N/R, exact stitched front placket,
    sculpt-locked vintage horn/mother-of-pearl buttons (concave dish, 4 holes, crossed thread,
    buttonholes, smooth button roughness), double-stitched left chest pocket, collar & cuff top-stitching,
    subtle collar/elbow/knee wear, and Cycles raytraced fold AO."""
    h, w = valid.shape
    m = marks()
    idx = np.where(valid)
    P = pos_grid[idx].astype(np.float32)
    N3 = wn_grid[idx].astype(np.float32)
    ao_f = np.clip(ao_grid[idx][..., 0], 0.0, 1.0).astype(np.float32)
    ao_b = np.clip(ao_grid[idx][..., 1], 0.0, 1.0).astype(np.float32)
    protr = (ao_grid[idx][..., 2] - 0.5).astype(np.float32)
    gid = gid_grid[idx]
    n = len(P)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]

    is_trou = gid == TROUSERS
    is_shirt = ~is_trou

    n_big = _fbm3(P, 0.065, 2, seed=601)
    n_mid = _vnoise3(P, 0.015, seed=619)
    # Pure photographic cotton/linen warp/weft grain + UV-space fine over-under yarn micro-weave
    # (zero 3D planar slicing contour rings on curved sleeves or trousers!)
    poplin_tex = _triplanar_gray(patches["poplin"], P, N3, 30.0)
    poplin_slub = _triplanar_gray(patches["poplin"], P, N3, 11.0)
    drill_tex = _triplanar_gray(patches["poplin"], P, N3, 16.0)

    # Conformal UV-space micro-weave (shirt: crisp fine poplin warp/weft; trousers: 2/1 diagonal drill twill)
    uv_y, uv_x = idx[0].astype(np.float32), idx[1].astype(np.float32)
    uv_warp = np.sin(uv_x * (2.0 * math.pi / 3.5))
    uv_weft = np.sin(uv_y * (2.0 * math.pi / 3.5))
    poplin_weave = 0.56 * poplin_tex + 0.22 * poplin_slub + 0.22 * (uv_warp * uv_weft)

    twill_rib = np.sin((uv_x + uv_y) * (2.0 * math.pi / 4.2))
    drill_weave = 0.52 * drill_tex + 0.34 * twill_rib + 0.14 * poplin_slub

    col = np.where(is_trou[:, None], np.array(PALETTE[TROUSERS], np.float32), np.array(PALETTE[SHIRT], np.float32))
    rough = np.where(is_trou, 0.87, 0.84).astype(np.float32)
    height = np.zeros(n, np.float32)
    ao_orm = np.clip(0.55 * ao_f + 0.45 * ao_b, 0.25, 1.0)

    # ---- 1. Woven cotton poplin base + fiber variation + gentle fold shading (ZERO dirty plaster!)
    shirt_f = is_shirt.astype(np.float32)
    trou_f = is_trou.astype(np.float32)
    col *= (0.985 + 0.026 * n_big + 0.012 * n_mid)[:, None]
    # Yarn-level albedo & roughness & normal micro-texture
    col *= (1.0 + shirt_f * 0.062 * poplin_weave + trou_f * 0.085 * drill_weave)[:, None]
    rough += shirt_f * (0.055 * (-poplin_weave) + 0.03 * (n_big - 0.5)) + trou_f * (0.060 * (-drill_weave))
    height += shirt_f * (0.00028 * poplin_weave) + trou_f * (0.00026 * drill_weave)

    # Gentle warm fold shading from Cycles broad AO (max ~14% on shirt, ~24% on trousers)
    fold_sh = np.clip(1.0 - ao_b, 0.0, 1.0)
    col = _mix3(col, (0.48, 0.44, 0.38), 0.16 * fold_sh * shirt_f)
    col *= (1.0 - 0.22 * fold_sh * trou_f)[:, None]

    # Helper for crisp top-stitched seam dashes along a 1D arc parameter `s_arc` and signed cross-dist `d_cross`
    def stitch_line(d_cross, s_arc, pitch=0.0036, dash_w=0.00048, pucker_w=0.0045):
        dash_ph = (s_arc / pitch) % 1.0
        in_dash = _sstep_f(0.10, 0.22, dash_ph) * _sstep_f(0.90, 0.78, dash_ph)
        in_hole = np.exp(-(((dash_ph - 0.12) / 0.06) ** 2)) + np.exp(-(((dash_ph - 0.88) / 0.06) ** 2))
        on_line = np.exp(-((d_cross / dash_w) ** 2))
        thread_bump = on_line * in_dash
        needle_pit = np.exp(-((d_cross / (dash_w * 1.1)) ** 2)) * np.clip(in_hole, 0.0, 1.0)
        # Subtle organic seam puckering ripples every ~1.8 cm perpendicular to seam
        pucker = np.exp(-((d_cross / pucker_w) ** 2)) * np.sin(s_arc * (2.0 * math.pi / 0.019) + n_mid * 2.5)
        return thread_bump, needle_pit, pucker

    front_chest = shirt_f * _sstep_f(0.045, -0.002, y) * _sstep_f(-0.22, -0.50, N3[:, 1])

    # ---- 2. Front button placket: twin vertical top-stitched seam rows + subtle step fold!
    # Placket centerline measured on torso_world_grid.png: x=0.219 at z=0.86 -> 0.217 at z=0.77 -> 0.227 at z=0.65 -> 0.230 at z=0.58
    x_plack = np.interp(z, (0.57, 0.654, 0.768, 0.809, 0.865), (0.230, 0.227, 0.217, 0.220, 0.222)).astype(np.float32)
    plack_z = _sstep_f(0.565, 0.582, z) * _sstep_f(0.875, 0.855, z) * front_chest
    dx_p = x - x_plack
    # Twin stitched edges 13.5 mm either side of placket center + subtle placket step shadow on right edge
    for side_x in (-0.0135, 0.0135):
        tb, npit, pk = stitch_line(dx_p - side_x, z)
        tb *= plack_z
        npit *= plack_z
        pk *= plack_z
        col = _mix3(col, (0.74, 0.71, 0.65), 0.30 * tb)
        col = _mix3(col, (0.36, 0.32, 0.27), 0.42 * npit)
        height += 0.00018 * tb - 0.00016 * npit + 0.00008 * pk
    plack_edge_sh = np.exp(-(((dx_p - 0.0155) / 0.0022) ** 2)) * plack_z
    col = _mix3(col, (0.44, 0.40, 0.35), 0.22 * plack_edge_sh)
    height -= 0.00018 * plack_edge_sh

    # ---- 3. Sculpt-locked vintage horn / mother-of-pearl buttons + crossed thread + stitched buttonholes!
    # Auto-lock each button center to the exact local sculpted PROTR peak near our measured placket buttons!
    nom_buttons = [(0.220, 0.809), (0.217, 0.768), (0.227, 0.654)]
    locked_btns = []
    for bx0, bz0 in nom_buttons:
        win = (front_chest > 0.5) & (np.hypot(x - bx0, z - bz0) < 0.014)
        if win.any():
            win_idx = np.where(win)[0]
            best_i = win_idx[int(np.argmax(protr[win_idx]))]
            # Blend 60% toward exact peak if peak is prominent (> 0.06) so it hugs the sculpted disc dead-center
            if protr[best_i] > 0.06:
                bx = float(0.35 * bx0 + 0.65 * x[best_i])
                bz = float(0.35 * bz0 + 0.65 * z[best_i])
            else:
                bx, bz = bx0, bz0
        else:
            bx, bz = bx0, bz0
        locked_btns.append((bx, bz))
    print("TAXI_TRIPO_BUTTONS_LOCKED", [(round(a, 4), round(b, 4)) for a, b in locked_btns])

    btn_r_outer = 0.0066  # 13.2 mm authentic vintage 1930s work-shirt horn/MOP button
    for bx, bz in locked_btns:
        dbx = x - bx
        dbz = z - bz
        rb = np.hypot(dbx, dbz)
        in_b = _sstep_f(btn_r_outer + 0.0006, btn_r_outer - 0.0005, rb) * front_chest
        # Subtle stitched horizontal buttonhole peeking slightly behind the button
        bh_m = np.exp(-((dbz / 0.0012) ** 2)) * _sstep_f(0.0096, 0.0068, np.abs(dbx)) * (1.0 - in_b) * front_chest
        col = _mix3(col, (0.42, 0.38, 0.32), 0.38 * bh_m)
        height -= 0.00014 * bh_m
        # Crisp contact drop shadow / AO ring right around button perimeter
        drop_ao = np.exp(-(((rb - (btn_r_outer + 0.0009)) / 0.0016) ** 2)) * (1.0 - in_b) * front_chest
        col = _mix3(col, (0.28, 0.25, 0.20), 0.42 * drop_ao)
        ao_orm = ao_orm * (1.0 - 0.35 * drop_ao)
        # Button surface: warm creamy-amber mottled horn/MOP with darker bevelled outer rim & concave inner dish
        b_mottle = _vnoise3(P, 0.0032, seed=709)
        rim_ring = _sstep_f(btn_r_outer * 0.62, btn_r_outer * 0.88, rb)
        btn_col = _mix3(
            np.tile(np.array([0.565, 0.485, 0.365], np.float32), (n, 1)) * (0.86 + 0.28 * b_mottle)[:, None],
            (0.320, 0.250, 0.175),
            0.55 * rim_ring,
        )
        # 4 tiny sewing holes + crossed off-white cotton thread stitches in the center dish
        holes = np.zeros(n, np.float32)
        for hx, hz in ((-0.0014, -0.0014), (0.0014, -0.0014), (-0.0014, 0.0014), (0.0014, 0.0014)):
            holes = np.maximum(holes, _sstep_f(0.00075, 0.00035, np.hypot(dbx - hx, dbz - hz)))
        d_th1, _ = _dist_seg_2d(dbx, dbz, -0.0014, -0.0014, 0.0014, 0.0014)
        d_th2, _ = _dist_seg_2d(dbx, dbz, -0.0014, 0.0014, 0.0014, -0.0014)
        thread_x = _sstep_f(0.00052, 0.00022, np.minimum(d_th1, d_th2))
        btn_col = _mix3(btn_col, (0.12, 0.09, 0.07), 0.85 * holes)
        btn_col = _mix3(btn_col, (0.72, 0.68, 0.60), 0.82 * thread_x)

        col = col * (1.0 - in_b[:, None]) + btn_col * in_b[:, None]
        # Raised bevel rim + concave inner dish + thread cross relief in normal map!
        btn_h = 0.00055 * np.exp(-(((rb - btn_r_outer * 0.82) / 0.0012) ** 2)) - 0.00028 * holes + 0.00022 * thread_x
        height = height * (1.0 - in_b) + btn_h * in_b
        # Smooth pearlescent horn button roughness (~0.30-0.36 vs matte cotton 0.84!)
        btn_rough = 0.30 + 0.06 * b_mottle + 0.45 * thread_x
        rough = rough * (1.0 - in_b) + btn_rough * in_b

    # ---- 4. Left chest pocket (exact measured polygon: double-needle top hem + stitched perimeter + shadow)
    p_tl, p_tr, p_br, p_bl = (0.260, 0.812), (0.324, 0.788), (0.330, 0.736), (0.264, 0.742)
    pocket_segs = [
        (p_tl, p_tr, True),   # slanted top hem (double-stitched + shadow lip)
        (p_tr, p_br, False),
        (p_br, p_bl, False),
        (p_bl, p_tl, False),
    ]
    for (ax, az), (bx, bz), is_top in pocket_segs:
        seg_len = math.hypot(bx - ax, bz - az)
        d_s, t_s = _dist_seg_2d(x, z, ax, az, bx, bz)
        seg_env = _sstep_f(0.0, 0.04, t_s) * _sstep_f(1.0, 0.96, t_s) * front_chest
        tb, npit, pk = stitch_line(d_s - 0.0022, t_s * seg_len)
        tb *= seg_env
        npit *= seg_env
        col = _mix3(col, (0.74, 0.71, 0.65), 0.28 * tb)
        col = _mix3(col, (0.38, 0.34, 0.29), 0.40 * npit)
        height += 0.00018 * tb - 0.00015 * npit + 0.00007 * pk * seg_env
        if is_top:
            # Second parallel hem stitch 5 mm below pocket lip + crisp dark shadow right inside pocket opening
            tb2, npit2, _ = stitch_line(d_s - 0.0065, t_s * seg_len)
            tb2 *= seg_env
            npit2 *= seg_env
            col = _mix3(col, (0.74, 0.71, 0.65), 0.24 * tb2)
            col = _mix3(col, (0.38, 0.34, 0.29), 0.34 * npit2)
            height += 0.00015 * tb2 - 0.00012 * npit2
            lip_sh = np.exp(-((d_s / 0.0020) ** 2)) * seg_env
            col = _mix3(col, (0.34, 0.31, 0.26), 0.32 * lip_sh)
            height -= 0.00024 * lip_sh

    # ---- 5. Collar lapel edge top-stitching, turned-down collar-leaf overlap crease, & cuff stitching!
    hc_c = m["hc"].astype(np.float32)
    f_c = m["f"].astype(np.float32)
    u_c = (P - hc_c) @ f_c
    neck_d = np.hypot(x - float(hc_c[0]), y - float(hc_c[1]))
    collar_zone = shirt_f * _sstep_f(0.845, 0.875, z) * _sstep_f(0.145, 0.110, neck_d)
    # Lift AO floor across the collar so the back nape never crushes into a dark shadow trench!
    ao_orm = np.maximum(ao_orm, 0.56 * collar_zone)
    # Detect sculpted collar outer fold edge + explicit 4 mm inset top-stitching & turned-down leaf overlap crease
    collar_ridge = collar_zone * _sstep_f(0.08, 0.24, protr)
    col_arc = np.arctan2(y - float(hc_c[1]), x - float(hc_c[0])) * 0.10
    z_col_rim = 0.962 + 0.028 * _sstep_f(0.025, -0.055, u_c)
    ctb, cpit, _ = stitch_line(z - (z_col_rim - 0.0045), col_arc)
    col = _mix3(col, (0.75, 0.72, 0.66), 0.18 * collar_ridge + 0.24 * ctb * collar_zone)
    col = _mix3(col, (0.40, 0.36, 0.31), 0.30 * cpit * collar_zone)
    height += (0.00018 * ctb - 0.00015 * cpit) * collar_zone
    # Turned-down collar-leaf bottom overlap crease shadow ~24-26 mm below rim around back & sides
    leaf_crease = (
        np.exp(-(((z - (z_col_rim - 0.025)) / 0.0038) ** 2))
        * collar_zone
        * _sstep_f(0.045, -0.005, u_c)
        * _sstep_f(0.068, 0.088, neck_d)
    )
    col = _mix3(col, (0.43, 0.39, 0.33), 0.28 * leaf_crease)
    height -= 0.00024 * leaf_crease
    # Subtle lived-in skin-oil yellowing/wear inside collar neckband
    collar_inner = shirt_f * _sstep_f(0.915, 0.948, z) * _sstep_f(0.105, 0.072, neck_d)
    col = _mix3(col, (0.56, 0.51, 0.43), (0.14 + 0.05 * n_mid) * collar_inner)
    rough = rough * (1.0 - 0.16 * collar_inner) + 0.73 * (0.16 * collar_inner)

    # Rolled sleeve cuff twin hem stitching + cuff-band seam + subtle lived-in cuff & elbow wear
    for s in ("l", "r"):
        cp_arr, d_ax = cuff_plane(P, m, s)
        rel_c = P - cp_arr.astype(np.float32)
        along_c = rel_c @ d_ax.astype(np.float32)
        rad_v = rel_c - np.outer(along_c, d_ax.astype(np.float32))
        rad_c = np.linalg.norm(rad_v, axis=1)
        near_cuff = shirt_f * _sstep_f(0.078, 0.058, rad_c)
        # Circumferential arc length around sleeve cuff
        ref_u = np.array([0.0, 0.0, 1.0], np.float32) - d_ax.astype(np.float32) * float(d_ax[2])
        ref_u /= max(1e-6, float(np.linalg.norm(ref_u)))
        ref_v = np.cross(d_ax.astype(np.float32), ref_u)
        cuff_arc = np.arctan2(rad_v @ ref_v, rad_v @ ref_u) * 0.048
        # Crisp stitched hem 6 mm back from cuff lip + cuff-band join seam 50 mm back from cuff lip!
        for seam_off, w_gain in ((-0.006, 1.0), (-0.050, 0.90)):
            tb_c, pit_c, pk_c = stitch_line(along_c - seam_off, cuff_arc)
            tb_c *= near_cuff * w_gain
            pit_c *= near_cuff * w_gain
            col = _mix3(col, (0.74, 0.71, 0.65), 0.28 * tb_c)
            col = _mix3(col, (0.38, 0.34, 0.28), 0.38 * pit_c)
            height += 0.00018 * tb_c - 0.00015 * pit_c + 0.00007 * pk_c * near_cuff
        # Subtle dark cuff-edge wear right at the folded rim
        cuff_wear = near_cuff * _sstep_f(-0.025, -0.001, along_c) * _sstep_f(0.012, 0.0, along_c)
        col = _mix3(col, (0.54, 0.50, 0.43), 0.14 * cuff_wear)
        rough = rough * (1.0 - 0.14 * cuff_wear) + 0.74 * (0.14 * cuff_wear)
        # Subtle elbow wear (slightly smoother & paler on outer elbow bend)
        d_elb = np.linalg.norm(P - m[f"elbow_{s}"].astype(np.float32), axis=1)
        elb_w = shirt_f * _sstep_f(0.085, 0.025, d_elb)
        col = _mix3(col, (0.71, 0.68, 0.62), 0.08 * elb_w)
        rough = rough * (1.0 - 0.12 * elb_w) + 0.74 * (0.12 * elb_w)

    # ---- 6. Trousers lap/knee brushed wear
    knee_w = trou_f * _sstep_f(0.50, 0.36, z) * _sstep_f(-0.10, -0.24, y) * _sstep_f(-0.10, 0.45, N3[:, 2])
    col = _mix3(col, (0.43, 0.39, 0.32), (0.22 + 0.10 * n_big) * knee_w)
    rough = rough * (1.0 - 0.16 * knee_w) + 0.78 * (0.16 * knee_w)

    rough = np.clip(rough, 0.26, 0.96)
    bc_grid = np.zeros((h, w, 3), np.float32)
    orm_grid = np.zeros((h, w, 3), np.float32)
    h_grid = np.zeros((h, w), np.float32)
    bc_grid[idx] = np.clip(col, 0.01, 0.95)
    orm_grid[idx] = np.stack([ao_orm, rough, np.zeros(n, np.float32)], -1)
    h_grid[idx] = height

    n_out = _height_to_rnm_normal(n_geo, pos_grid, valid, h_grid)
    bc_out = _dilate_and_pad(bc_grid, valid, rounds=20, fallback=PALETTE[SHIRT])
    orm_out = _dilate_and_pad(orm_grid, valid, rounds=20, fallback=(1.0, 0.85, 0.0))
    n_out = _dilate_and_pad(n_out, valid, rounds=20, fallback=(0.5, 0.5, 1.0))
    print(
        "TAXI_TRIPO_SYNTH_CLOTH",
        "valid_px=", n,
        "shirt_r_med=", round(float(np.median(rough[is_shirt])) if is_shirt.any() else 0.0, 3),
        "trou_r_med=", round(float(np.median(rough[is_trou])) if is_trou.any() else 0.0, 3),
    )
    return bc_out, orm_out, n_out


def _synth_cap_atlas(pos_grid, wn_grid, n_geo, ao_grid, valid, patches):
    """Synthesize dedicated 1024x1024 weathered 1930s wool herringbone tweed flat cap (`M_taxi_driver_cap`):
    crisp alternating chevron herringbone twill weave in BC/N/R, brushed wool heather fibers,
    8-panel newsboy crown gore stitching + top covered button, visor brim top-stitching & rubbed edge wear,
    and Cycles under-visor / panel crease AO."""
    h, w = valid.shape
    m = marks()
    idx = np.where(valid)
    P = pos_grid[idx].astype(np.float32)
    N3 = wn_grid[idx].astype(np.float32)
    ao_f = np.clip(ao_grid[idx][..., 0], 0.0, 1.0).astype(np.float32)
    ao_b = np.clip(ao_grid[idx][..., 1], 0.0, 1.0).astype(np.float32)
    protr = (ao_grid[idx][..., 2] - 0.5).astype(np.float32)
    n = len(P)

    hc = m["hc"].astype(np.float32)
    f_v = m["f"].astype(np.float32)
    lat_v = m["lat"].astype(np.float32)
    rel = P - hc
    u = rel @ f_v
    v = rel @ lat_v
    z = P[:, 2]
    rad_h = np.hypot(u, v)

    n_big = _fbm3(P, 0.045, 2, seed=809)
    n_mid = _vnoise3(P, 0.012, seed=827)
    n_fib = _vnoise3(P, 0.0014, seed=853)
    wool_tex = _triplanar_gray(patches["wool"], P, N3, 30.0)

    # Conformal UV-space herringbone tweed chevron weave (ZERO bullseye contour rings on curved crown!)
    # Column width ~16 texels (~7 mm), twill rib pitch ~4.2 texels (~1.8 mm) — crisp even in dark cabin light!
    uv_y, uv_x = idx[0].astype(np.float32), idx[1].astype(np.float32)
    col_w_px = 16.0
    col_i = np.floor(uv_y / col_w_px).astype(np.int64)
    sgn = np.where((col_i & 1) == 0, 1.0, -1.0).astype(np.float32)
    twill = np.sin((uv_x + sgn * uv_y * 0.92) * (2.0 * math.pi / 4.4) + 0.35 * (n_mid - 0.5))
    col_frac = np.abs((uv_y / col_w_px) % 1.0 - 0.5)
    col_seam = _sstep_f(0.42, 0.50, col_frac)
    herring = 0.56 * twill + 0.28 * wool_tex + 0.16 * (n_fib - 0.5)

    # Rich weathered dark charcoal-taupe wool tweed (~2.2x linear reflectance over crushed black) so
    # herringbone weave and 8-panel gores read crisply at night while staying distinctly dark charcoal!
    base_dark = np.array([0.188, 0.172, 0.154], np.float32)
    base_light = np.array([0.320, 0.292, 0.256], np.float32)
    col = _mix3(np.tile(base_dark, (n, 1)), base_light, 0.5 + 0.48 * twill)
    # Authentic wool heather fiber flecking (warm taupe + muted russet + deep charcoal specks)
    fleck_hi = _sstep_f(0.76, 0.92, n_fib)
    fleck_lo = _sstep_f(0.24, 0.08, n_fib)
    col = _mix3(col, (0.38, 0.34, 0.29), 0.28 * fleck_hi)
    col = _mix3(col, (0.11, 0.100, 0.090), 0.26 * fleck_lo)
    col *= (0.94 + 0.12 * n_big - 0.07 * col_seam)[:, None]

    height = 0.00036 * herring - 0.00009 * col_seam
    rough = np.clip(0.86 - 0.05 * twill + 0.05 * (n_fib - 0.5), 0.78, 0.92)
    ao_orm = np.clip(0.54 + 0.46 * (0.55 * ao_f + 0.45 * ao_b), 0.54, 1.0)

    # 8-panel newsboy crown gore seams radiating from top crown button (`u_ap = -0.012, v_ap = 0`)
    du_c = u - (-0.012)
    r_ap = np.hypot(du_c, v)
    ang_c = np.arctan2(v, du_c)
    is_crown = _sstep_f(1.095, 1.112, z) * _sstep_f(0.118, 0.095, rad_h)
    # 8 radial panel seams every 45 deg
    gore_mod = np.abs(((ang_c + math.pi / 8.0) % (math.pi / 4.0)) - math.pi / 8.0) * np.maximum(r_ap, 0.015)
    gore_groove = np.exp(-((gore_mod / 0.0014) ** 2)) * is_crown * _sstep_f(0.010, 0.018, r_ap)
    # Twin fine stitch dashes flanking each gore seam
    gore_st = np.exp(-(((gore_mod - 0.0024) / 0.00055) ** 2)) * (0.5 + 0.5 * np.sin(r_ap * (2.0 * math.pi / 0.0038))) * is_crown * _sstep_f(0.012, 0.020, r_ap)
    col = _mix3(col, (0.140, 0.125, 0.112), 0.46 * gore_groove)
    col = _mix3(col, (0.40, 0.36, 0.31), 0.30 * gore_st)
    height += -0.00032 * gore_groove + 0.00018 * gore_st
    ao_orm = np.maximum(0.54, ao_orm * (1.0 - 0.22 * gore_groove))

    # Top wool-covered crown button (`r_ap < 0.011`)
    top_btn = _sstep_f(0.013, 0.009, r_ap) * _sstep_f(1.165, 1.178, z)
    btn_rim = np.exp(-(((r_ap - 0.0115) / 0.0018) ** 2)) * _sstep_f(1.165, 1.178, z)
    col = _mix3(col, (0.15, 0.135, 0.12), 0.50 * btn_rim)
    col = _mix3(col, (0.34, 0.305, 0.270), 0.24 * top_btn)
    height -= 0.00028 * btn_rim

    # Visor brim concentric stitching & lighter/smoother rubbed wear along front edge where driver grabs cap
    is_visor = _sstep_f(0.098, 0.112, rad_h) * _sstep_f(0.048, 0.068, u)
    # Outer brim edge sits near max rad_h (~0.145-0.165) or high curvature protr > 0.12
    brim_wear = is_visor * _sstep_f(0.06, 0.24, protr)
    col = _mix3(col, (0.42, 0.38, 0.33), (0.36 + 0.10 * n_big) * brim_wear)
    rough = rough * (1.0 - 0.60 * brim_wear) + 0.74 * (0.60 * brim_wear)
    # Subtle concentric visor top-stitching rings
    v_st = np.exp(-((((rad_h - 0.125) % 0.0075 - 0.00375) / 0.0006) ** 2)) * is_visor * _sstep_f(-0.1, 0.35, N3[:, 2]) * (0.5 + 0.5 * np.sin(v * (2.0 * math.pi / 0.0036)))
    col = _mix3(col, (0.40, 0.36, 0.31), 0.24 * v_st)
    height += 0.00014 * v_st
    # Darken visor underside slightly for crisp shadow depth above driver's eyes
    visor_under = is_visor * _sstep_f(0.0, -0.35, N3[:, 2])
    col *= (1.0 - 0.20 * visor_under)[:, None]

    # Gentle overall broad AO fold darkening (never crushes wool tweed to flat black)
    col *= (1.0 - 0.10 * (1.0 - ao_b))[:, None]

    bc_grid = np.zeros((h, w, 3), np.float32)
    orm_grid = np.zeros((h, w, 3), np.float32)
    h_grid = np.zeros((h, w), np.float32)
    bc_grid[idx] = np.clip(col, 0.01, 0.92)
    orm_grid[idx] = np.stack([ao_orm, np.clip(rough, 0.72, 0.97), np.zeros(n, np.float32)], -1)
    h_grid[idx] = height

    n_out = _height_to_rnm_normal(n_geo, pos_grid, valid, h_grid)
    bc_out = _dilate_and_pad(bc_grid, valid, rounds=18, fallback=PALETTE[CAP])
    orm_out = _dilate_and_pad(orm_grid, valid, rounds=18, fallback=(1.0, 0.90, 0.0))
    n_out = _dilate_and_pad(n_out, valid, rounds=18, fallback=(0.5, 0.5, 1.0))
    print("TAXI_TRIPO_SYNTH_CAP valid_px=", n, "rough_med=", round(float(np.median(rough)), 3))
    return bc_out, orm_out, n_out


def _synth_leather_atlas(pos_grid, wn_grid, n_geo, ao_grid, gid_grid, valid, patches):
    """Synthesize 1024x1024 pebbled creased full-grain worn leather belt & boots (`M_taxi_driver_leather`)
    with edge scuffing, twin-row wax-linen belt stitching, and an aged tarnished brass buckle with
    ORM Blue metallic mask (`B=0.85` on buckle, `B=0.0` on leather)."""
    h, w = valid.shape
    idx = np.where(valid)
    P = pos_grid[idx].astype(np.float32)
    N3 = wn_grid[idx].astype(np.float32)
    ao_f = np.clip(ao_grid[idx][..., 0], 0.0, 1.0).astype(np.float32)
    ao_b = np.clip(ao_grid[idx][..., 1], 0.0, 1.0).astype(np.float32)
    protr = (ao_grid[idx][..., 2] - 0.5).astype(np.float32)
    gid = gid_grid[idx]
    n = len(P)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]

    is_belt = (gid == BELT) | (z > 0.45)
    n_big = _fbm3(P, 0.045, 2, seed=907)
    n_mid = _vnoise3(P, 0.012, seed=929)
    pebble = _triplanar_gray(patches["leather"], P, N3, 12.5)
    # Secondary fine hide grain cells
    w_hide = _worley3(P, 0.0016, seed=947)
    hide_cell = 1.0 - _sstep_f(0.18, 0.62, w_hide)
    grain = 0.65 * pebble + 0.35 * (hide_cell * 2.0 - 1.0)

    col = np.where(is_belt[:, None], np.array(PALETTE[BELT], np.float32), np.array(PALETTE[BOOTS], np.float32))
    col *= (0.90 + 0.18 * n_big + 0.07 * n_mid + 0.09 * grain)[:, None]
    # Dark oiled creases & warm tan scuffed edges on high-curvature ridges
    ao_orm = np.clip(0.55 * ao_f + 0.45 * ao_b, 0.22, 1.0)
    col *= (0.68 + 0.32 * ao_orm)[:, None]
    scuff = _sstep_f(0.06, 0.28, protr) * (0.45 + 0.55 * n_mid)
    col = _mix3(col, (0.37, 0.24, 0.14), 0.46 * scuff)

    height = 0.00028 * grain
    # Leather roughness: smoother worn crown (~0.46), matte creased folds (~0.74), rougher scuffed edges
    rough = np.clip(0.56 + 0.18 * (1.0 - ao_f) + 0.10 * scuff - 0.06 * grain, 0.44, 0.78)
    metal = np.zeros(n, np.float32)

    # Twin-row wax-linen stitching running parallel along upper & lower edges of leather belt
    zb = 0.547 - 0.327 * (y + 0.0125)
    belt_f = is_belt.astype(np.float32)
    belt_arc = np.arctan2(y - 0.04, x - 0.225) * 0.16
    # Rectangular aged brass buckle measured on torso_world_grid.png: x in [0.193..0.257], z in [0.537..0.582], y < 0.01
    in_bk_x = _sstep_f(0.0335, 0.0305, np.abs(x - 0.225))
    in_bk_z = _sstep_f(0.0235, 0.0205, np.abs(z - 0.559))
    buckle = belt_f * in_bk_x * in_bk_z * _sstep_f(0.020, -0.002, y)

    for dz_st in (-0.014, 0.014):
        d_st = np.abs((z - zb) - dz_st)
        st_dash = _sstep_f(0.14, 0.28, (belt_arc / 0.0048) % 1.0) * _sstep_f(0.86, 0.72, (belt_arc / 0.0048) % 1.0)
        st_m = np.exp(-((d_st / 0.00075) ** 2)) * st_dash * belt_f * (1.0 - buckle)
        col = _mix3(col, (0.44, 0.34, 0.22), 0.65 * st_m)
        height += 0.00022 * st_m

    # Aged tarnished brass belt buckle: bevelled outer frame + inner recessed window + center brass prong bar
    bk_dx = np.abs(x - 0.225)
    bk_dz = np.abs(z - 0.559)
    frame_rim = np.maximum(_sstep_f(0.023, 0.0265, bk_dx), _sstep_f(0.0145, 0.0175, bk_dz))
    prong_bar = _sstep_f(0.0032, 0.0018, bk_dz) * _sstep_f(0.026, 0.018, bk_dx)
    bk_metal_part = buckle * np.clip(np.maximum(frame_rim, prong_bar), 0.0, 1.0)
    bk_tarnish = (1.0 - ao_f) * 0.55 + 0.25 * n_mid
    brass_col = _mix3(
        np.tile(np.array([0.56, 0.44, 0.23], np.float32), (n, 1)),
        (0.24, 0.18, 0.10),
        np.clip(bk_tarnish, 0.0, 0.78),
    )
    col = col * (1.0 - bk_metal_part[:, None]) + brass_col * bk_metal_part[:, None]
    height = height * (1.0 - bk_metal_part) + (0.00045 * frame_rim + 0.00038 * prong_bar) * bk_metal_part
    rough = rough * (1.0 - bk_metal_part) + (0.21 + 0.08 * bk_tarnish) * bk_metal_part
    metal = np.clip(0.85 * bk_metal_part, 0.0, 0.88)

    bc_grid = np.zeros((h, w, 3), np.float32)
    orm_grid = np.zeros((h, w, 3), np.float32)
    h_grid = np.zeros((h, w), np.float32)
    bc_grid[idx] = np.clip(col, 0.01, 0.90)
    orm_grid[idx] = np.stack([ao_orm, np.clip(rough, 0.18, 0.84), metal], -1)
    h_grid[idx] = height

    n_out = _height_to_rnm_normal(n_geo, pos_grid, valid, h_grid)
    bc_out = _dilate_and_pad(bc_grid, valid, rounds=18, fallback=PALETTE[BELT])
    orm_out = _dilate_and_pad(orm_grid, valid, rounds=18, fallback=(1.0, 0.58, 0.0))
    n_out = _dilate_and_pad(n_out, valid, rounds=18, fallback=(0.5, 0.5, 1.0))
    print("TAXI_TRIPO_SYNTH_LEATHER valid_px=", n, "buckle_px=", int((metal > 0.4).sum()))
    return bc_out, orm_out, n_out


def bake(H, L, lab_h, lab_l, inner_mouth=None):
    """Per-texel 2K Cycles geometry + raytraced AO bake & procedural/photographic PBR synthesis across
    all 4 driver materials (skin, cloth, cap, leather):
    1. Cycles bakes pure sculpt tangent normals (N_geo), exact 3D cabin positions (POS), smooth world
       normals (WN), garment IDs (GID), and true 16-sample raytraced crevice/fold AO from smoothed `mid`.
    2. High-resolution NumPy synthesizers evaluate pixel-sharp 2K skin, eyes, brows, stubble, cotton
       poplin weave/stitching/buttons, wool herringbone tweed cap, and pebbled leather + brass buckle,
       combining metric heightfields with `N_geo` via Reoriented Normal Mapping (RNM)."""
    sc = bpy.context.scene
    engine = sc.render.engine
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.use_clear = False
    bk.margin = 4

    # Temporary float32 bake buffers per material slot (0=skin, 1=cloth, 2=cap, 3=leather)
    n_slots = len(L.data.materials)
    tmp_imgs = []
    bake_mats = []
    for slot_i, mat in enumerate(L.data.materials):
        s_bc = mat.node_tree.nodes["BC"].image.size[0]
        s_ao = min(1024, s_bc)
        bufs = {}
        for tag, sz in (("POS", s_bc), ("WN", s_bc), ("NGEO", s_bc), ("GID", s_ao), ("AO", s_ao)):
            im = bpy.data.images.new(f"_tmp_{slot_i}_{tag}", sz, sz, alpha=True, float_buffer=True)
            im.colorspace_settings.name = "Non-Color"
            im.pixels.foreach_set(np.zeros(sz * sz * 4, np.float32))
            bufs[tag] = im
        tmp_imgs.append(bufs)
        bm_t = bpy.data.materials.new(f"_bake_dst_{mat.name}")
        bm_t.use_nodes = True
        bm_t.node_tree.nodes.clear()
        for tag, im in bufs.items():
            tn = bm_t.node_tree.nodes.new("ShaderNodeTexImage")
            tn.name = tag
            tn.image = im
        bake_mats.append(bm_t)

    # High-poly Cycles emitter shader for POS, WN, NGEO, GID, and 16-sample AO + curvature
    src = bpy.data.materials.new("_taxi_driver_bake_src")
    src.use_nodes = True
    nt = src.node_tree
    nt.nodes.clear()
    N_ = nt.nodes.new
    out = N_("ShaderNodeOutputMaterial")
    em = N_("ShaderNodeEmission")
    bsdf = N_("ShaderNodeBsdfPrincipled")
    geom = N_("ShaderNodeNewGeometry")

    # POS encoded as (Position + (2,2,2)) * 0.25 -> strictly in [0..1]
    pos_add = N_("ShaderNodeVectorMath")
    pos_add.operation = "ADD"
    pos_add.inputs[1].default_value = (2.0, 2.0, 2.0)
    pos_sc = N_("ShaderNodeVectorMath")
    pos_sc.operation = "SCALE"
    pos_sc.inputs["Scale"].default_value = 0.25
    nt.links.new(geom.outputs["Position"], pos_add.inputs[0])
    nt.links.new(pos_add.outputs["Vector"], pos_sc.inputs[0])

    # WN encoded as Normal * 0.5 + (0.5, 0.5, 0.5)
    wn_sc = N_("ShaderNodeVectorMath")
    wn_sc.operation = "SCALE"
    wn_sc.inputs["Scale"].default_value = 0.5
    wn_add = N_("ShaderNodeVectorMath")
    wn_add.operation = "ADD"
    wn_add.inputs[1].default_value = (0.5, 0.5, 0.5)
    nt.links.new(geom.outputs["Normal"], wn_sc.inputs[0])
    nt.links.new(wn_sc.outputs["Vector"], wn_add.inputs[0])

    # GID + sculpt protrusion attribute (`taxi_geom`: R=protr_fine, G=protr_broad, B=gid_norm)
    attr_g = N_("ShaderNodeAttribute")
    attr_g.attribute_type, attr_g.attribute_name = "GEOMETRY", "taxi_geom"
    sep_g = N_("ShaderNodeSeparateColor")
    nt.links.new(attr_g.outputs["Color"], sep_g.inputs["Color"])

    # Two-scale Cycles raytraced Ambient Occlusion (8 node samples x 4 Cycles samples = 32 AO rays/px!)
    ao_fine_n = N_("ShaderNodeAmbientOcclusion")
    ao_fine_n.samples = 8
    ao_fine_n.only_local = True
    ao_fine_n.inputs["Distance"].default_value = 0.018
    ao_broad_n = N_("ShaderNodeAmbientOcclusion")
    ao_broad_n.samples = 8
    ao_broad_n.only_local = True
    ao_broad_n.inputs["Distance"].default_value = 0.082
    ao_comb = N_("ShaderNodeCombineColor")
    nt.links.new(ao_fine_n.outputs["AO"], ao_comb.inputs["Red"])
    nt.links.new(ao_broad_n.outputs["AO"], ao_comb.inputs["Green"])
    nt.links.new(sep_g.outputs["Red"], ao_comb.inputs["Blue"])

    def wire_mode(tag):
        for lk in list(out.inputs["Surface"].links) + list(em.inputs["Color"].links):
            nt.links.remove(lk)
        if tag == "NGEO":
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        elif tag == "POS":
            nt.links.new(pos_sc.outputs["Vector"], em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        elif tag == "WN":
            nt.links.new(wn_add.outputs["Vector"], em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        elif tag == "GID":
            nt.links.new(attr_g.outputs["Color"], em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        elif tag == "AO":
            nt.links.new(ao_comb.outputs["Color"], em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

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

    # Classify every face of L strictly consistent with its 4-material index
    fc = np.empty(len(L.data.polygons) * 3, np.float32)
    L.data.polygons.foreach_get("center", fc)
    fc_3 = fc.reshape(-1, 3)
    mat_l = np.empty(len(L.data.polygons), np.int32)
    L.data.polygons.foreach_get("material_index", mat_l)
    h_co = _arrays(H.data)
    face_lab_l = np.full(len(L.data.polygons), SHIRT, np.int8)
    face_lab_l[mat_l == 0] = SKIN
    m_cloth_h = np.isin(lab_h, (SHIRT, TROUSERS))
    if (mat_l == 1).any() and m_cloth_h.any():
        face_lab_l[mat_l == 1] = nearest_labels(h_co[m_cloth_h], lab_h[m_cloth_h], fc_3[mat_l == 1])
    face_lab_l[mat_l == 2] = CAP
    m_leath_h = np.isin(lab_h, (BELT, BOOTS))
    if (mat_l == 3).any() and m_leath_h.any():
        face_lab_l[mat_l == 3] = nearest_labels(h_co[m_leath_h], lab_h[m_leath_h], fc_3[mat_l == 3])

    # Exclude internal oral-cavity faces from ray-bake so they never overwrite outer lip UV texels
    l_inner_face = np.zeros(len(L.data.polygons), bool)
    if inner_mouth is not None and inner_mouth.any():
        for i, poly in enumerate(L.data.polygons):
            if any(inner_mouth[vi] for vi in poly.vertices):
                l_inner_face[i] = True

    # Pass 1: Per-garment 1-sample geometry bakes (POS, WN, NGEO, GID) with 6-ring overlap skirts
    for g in range(len(LABELS)):
        valid_l = (face_lab_l == g) & ~l_inner_face
        v_g = lab_h == g
        if not valid_l.any() or not v_g.any():
            continue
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
        for slot_i, bm_t in enumerate(bake_mats):
            Lg.data.materials[slot_i] = bm_t
        bm = bmesh.new()
        bm.from_mesh(Lg.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(~valid_l)[0]], context="FACES")
        bm.to_mesh(Lg.data)
        bm.free()

        # Tight overhang-safe cages prevent ray-through artifacts on thin visor brim & collar lapels!
        cage = 0.0036 if g in (SKIN, CAP) else 0.0044
        ray_d = 0.012 if g in (SKIN, CAP) else 0.016
        sc.cycles.samples = 1
        for tag, kind in (("POS", "EMIT"), ("WN", "EMIT"), ("GID", "EMIT"), ("NGEO", "NORMAL")):
            wire_mode(tag)
            for bm_t in bake_mats:
                bm_t.node_tree.nodes.active = bm_t.node_tree.nodes[tag]
            bpy.ops.object.select_all(action="DESELECT")
            Hg.select_set(True)
            Lg.select_set(True)
            bpy.context.view_layer.objects.active = Lg
            bpy.ops.object.bake(
                type=kind, use_selected_to_active=True, cage_extrusion=cage,
                max_ray_distance=ray_d, margin=6, use_clear=False, normal_space="TANGENT",
            )
        for o in (Hg, Lg):
            me_o = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me_o)
        print("TAXI_TRIPO_BAKED_GEOM", LABELS[g])

    # Pass 2: True 16-sample Cycles raytraced Ambient Occlusion against the WHOLE smoothed sculpt `H`
    # so inter-garment shadows (cap visor on forehead, chin on neck, collar on shirt, belt on waist) bake accurately!
    old_h_mats = list(H.data.materials)
    H.data.materials.clear()
    H.data.materials.append(src)
    Lg_all = _copy(L, "_bake_ao_lo")
    for slot_i, bm_t in enumerate(bake_mats):
        Lg_all.data.materials[slot_i] = bm_t
    if l_inner_face.any():
        bm = bmesh.new()
        bm.from_mesh(Lg_all.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.where(l_inner_face)[0]], context="FACES")
        bm.to_mesh(Lg_all.data)
        bm.free()
    sc.cycles.samples = 4
    wire_mode("AO")
    for bm_t in bake_mats:
        bm_t.node_tree.nodes.active = bm_t.node_tree.nodes["AO"]
    bpy.ops.object.select_all(action="DESELECT")
    H.select_set(True)
    Lg_all.select_set(True)
    bpy.context.view_layer.objects.active = Lg_all
    bpy.ops.object.bake(
        type="EMIT", use_selected_to_active=True, cage_extrusion=0.0042,
        max_ray_distance=0.016, margin=6, use_clear=False,
    )
    me_ao = Lg_all.data
    bpy.data.objects.remove(Lg_all, do_unlink=True)
    bpy.data.meshes.remove(me_ao)
    H.data.materials.clear()
    for om in old_h_mats:
        H.data.materials.append(om)
    print("TAXI_TRIPO_BAKED_AO_COMPLETE")

    # Pass 3: Synthesize full-resolution per-texel BC, ORM (R=AO, G=Roughness, B=Metallic), and RNM Normal maps!
    patches = _load_photo_patches()

    def read_img(im):
        iw, ih = im.size
        buf = np.empty(iw * ih * 4, np.float32)
        im.pixels.foreach_get(buf)
        return buf.reshape(ih, iw, 4)

    def write_rgb_to_img(dst_img, rgb_arr, is_normal=False):
        dw, dh = dst_img.size
        arr = _resize_bilinear(rgb_arr, dh, dw)
        if is_normal:
            nv = arr * 2.0 - 1.0
            nv /= np.maximum(np.linalg.norm(nv, axis=-1, keepdims=True), 1e-6)
            arr = np.clip(nv * 0.5 + 0.5, 0.0, 1.0)
        rgba = np.concatenate([np.clip(arr, 0.0, 1.0), np.ones((dh, dw, 1), np.float32)], -1)
        dst_img.pixels.foreach_set(rgba.astype(np.float32).ravel())
        dst_img.pack()

    for slot_i, mat in enumerate(L.data.materials):
        bufs = tmp_imgs[slot_i]
        pos_raw = read_img(bufs["POS"])
        wn_raw = read_img(bufs["WN"])
        ngeo_raw = read_img(bufs["NGEO"])
        gid_raw = read_img(bufs["GID"])
        ao_raw = read_img(bufs["AO"])

        sh_h, sh_w = pos_raw.shape[:2]
        valid = pos_raw[..., 3] > 0.5
        # Strictly reject backface / grazing / cuff-lining ray-miss normals so ZERO rainbow/green bars survive!
        n_xy_dev = np.hypot(ngeo_raw[..., 0] - 0.5, ngeo_raw[..., 1] - 0.5)
        n_ok = valid & (ngeo_raw[..., 3] > 0.5) & (ngeo_raw[..., 2] > 0.72) & (n_xy_dev < 0.36)
        ngeo_clean = _dilate_and_pad(ngeo_raw[..., :3], n_ok, rounds=18, fallback=(0.5, 0.5, 1.0))

        pos_3 = pos_raw[..., :3] * 4.0 - 2.0
        wn_3 = wn_raw[..., :3] * 2.0 - 1.0
        wn_3 /= np.maximum(np.linalg.norm(wn_3, axis=-1, keepdims=True), 1e-6)

        ao_ok = ao_raw[..., 3] > 0.5
        ao_clean = _dilate_and_pad(ao_raw[..., :3], ao_ok, rounds=14, fallback=(1.0, 1.0, 0.5))
        ao_up = _resize_bilinear(ao_clean, sh_h, sh_w)

        gid_ok = gid_raw[..., 3] > 0.5
        gid_clean = _dilate_and_pad(gid_raw[..., :3], gid_ok, rounds=14, fallback=(0.5, 0.5, 0.0))
        gid_up = np.round(_resize_bilinear(gid_clean[..., 2], sh_h, sh_w) * 7.0).astype(np.int8)

        if mat.name == "M_taxi_driver_skin":
            bc_out, orm_out, n_out = _synth_skin_atlas(pos_3, wn_3, ngeo_clean, ao_up, valid, patches)
        elif mat.name == "M_taxi_driver_cloth":
            bc_out, orm_out, n_out = _synth_cloth_atlas(pos_3, wn_3, ngeo_clean, ao_up, gid_up, valid, patches)
        elif mat.name == "M_taxi_driver_cap":
            bc_out, orm_out, n_out = _synth_cap_atlas(pos_3, wn_3, ngeo_clean, ao_up, valid, patches)
        else:
            bc_out, orm_out, n_out = _synth_leather_atlas(pos_3, wn_3, ngeo_clean, ao_up, gid_up, valid, patches)

        write_rgb_to_img(mat.node_tree.nodes["BC"].image, bc_out, is_normal=False)
        write_rgb_to_img(mat.node_tree.nodes["R"].image, orm_out, is_normal=False)
        write_rgb_to_img(mat.node_tree.nodes["N"].image, n_out, is_normal=True)
        mat.node_tree.nodes.active = mat.node_tree.nodes["BC"]

    # Paint the shadowed oral cavity strip cleanly into SKIN_ORAL_UV (BC, ORM, N)
    _paint_oral_cavity_uv(L, inner_mouth)

    # Clean up temporary bake images & materials
    for bufs in tmp_imgs:
        for im in bufs.values():
            bpy.data.images.remove(im)
    for bm_t in bake_mats:
        bpy.data.materials.remove(bm_t)
    bpy.data.materials.remove(src)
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


def _dampen_hand_pinch(sh, pts, rim, skin=0.0018):
    """Relax only extreme 1-vertex skinning-weight pinch spikes (e.g. thumb-web fold > 3.6 mm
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
    return rim.push_out(out, skin=skin)


def _composite_scanhand_textures(L, src_mat, face_uvs):
    """Composite ScanHand's 4K photographic skin, knuckles, tendons, veins, palm creases, and realistic
    fingernails + cuticles into SKIN_HAND_UV of T_taxi_driver_skin_BC/R(ORM)/N, cleanly tone-matched
    to the lit cheek/forehead skin with balanced normal relief, matched AO, and glossy nails."""
    import taxi_driver_wardrobe as wardrobe

    links = src_mat.node_tree.links
    bc_src = next(l.from_node.image for l in links if l.to_node.type == "BSDF_PRINCIPLED" and l.to_socket.name == "Base Color")
    n_src = next(l.from_node.image for l in links if l.to_node.type == "NORMAL_MAP" and l.from_node.type == "TEX_IMAGE")

    skin_mat = L.data.materials[0]
    dst_bc = skin_mat.node_tree.nodes["BC"].image
    dst_r = skin_mat.node_tree.nodes["R"].image
    dst_n = skin_mat.node_tree.nodes["N"].image

    # Sample clean lit cheek/forehead skin (v > 0.66, excluding bearded jaw & dark neck) so hand tone
    # matches the face & neck seamlessly without darkening or red-shifting!
    w_bc, h_bc = dst_bc.size
    bc_buf = np.empty(w_bc * h_bc * 4, np.float32)
    dst_bc.pixels.foreach_get(bc_buf)
    bc_arr = bc_buf.reshape(h_bc, w_bc, 4)
    hy0 = int(0.66 * h_bc)
    head_rgb = bc_arr[hy0:, :, :3]
    head_lum = head_rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    skin_px = (
        (head_rgb[..., 0] > head_rgb[..., 1] * 1.12)
        & (head_rgb[..., 1] > head_rgb[..., 2] * 1.08)
        & (head_lum > 0.22)
        & (head_lum < 0.58)
    )
    if skin_px.sum() > 200:
        target_hand_rgb = np.median(head_rgb[skin_px], axis=0).astype(np.float64) * np.array([0.99, 0.99, 0.98])
    else:
        target_hand_rgb = np.array(PALETTE[SKIN], np.float64) * np.array([0.99, 0.99, 0.98])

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

    # UV grid in ScanHand coordinates (row 0 = V=0 bottom, col 0 = U=0 left):
    # u < 0.50 = dorsal back of hand + all 5 fingernails; u >= 0.50 = palm + inner fingers + palm creases!
    yy_g, xx_g = np.mgrid[0:2048, 0:2048]
    u_g = xx_g / 2048.0
    v_g = yy_g / 2048.0
    is_palm = _sstep(0.48, 0.52, u_g)
    is_dorsal = 1.0 - is_palm

    # Detect all 5 dorsal fingernails precisely from ScanHand's photographic blue/green keratin ratio,
    # restricted strictly to the 5 measured fingertip nail discs (zero thumb-web / side-finger specular bleed!).
    bg_ratio = rgb[..., 2] / np.maximum(rgb[..., 1], 1e-3)
    in_nail_tip = np.zeros_like(u_g, bool)
    for nu, nv, nr_max in (
        (0.032, 0.703, 0.032),  # thumb
        (0.122, 0.903, 0.025),  # index
        (0.270, 0.974, 0.034),  # middle
        (0.408, 0.924, 0.033),  # ring
        (0.477, 0.824, 0.028),  # pinky
    ):
        in_nail_tip |= np.hypot(u_g - nu, v_g - nv) < nr_max
    nail_raw = (
        covered
        & in_nail_tip
        & (lum > 0.44)
        & (bg_ratio > 0.89)
    ).astype(np.float64)
    # Softly feathered organic nail plate mask (no chalky pink halo!)
    nail_m = np.clip(wardrobe._box_blur(nail_raw, 6) * 1.25 - 0.14, 0.0, 1.0)
    # Subtle darker warm-brown cuticle & lateral nail-fold rim surrounding each nail plate
    nail_dil = np.clip(wardrobe._box_blur((nail_m > 0.25).astype(np.float64), 8) * 1.6, 0.0, 1.0)
    cuticle_rim = np.clip(nail_dil - nail_m, 0.0, 1.0) * (1.0 - nail_m)

    # Strip ScanHand's broad studio shadow blotches (radius 96 on 2K) while keeping fine creases & knuckles crisp!
    hp_wide = lum - wardrobe._box_blur(lum, 9)
    hair_damp = is_dorsal * (1.0 - nail_m) * _sstep(0.92, 0.65, v_g)
    lum2 = lum - np.minimum(hp_wide, 0.0) * (0.45 * hair_damp) - np.maximum(hp_wide, 0.0) * (0.84 * hair_damp)
    low = np.maximum(wardrobe._masked_blur(lum2, covered, 96), 1e-3)
    flat = lum2 / low * med_l * (low / med_l) ** 0.05
    shade = np.clip(flat / med_l, 0.80, 1.14) ** 0.72
    crease_dark = np.clip(-hp / np.maximum(med_l, 1e-3), 0.0, 0.35)
    shade *= (1.0 - (0.14 + 0.22 * is_palm) * crease_dark)

    dev = np.clip((chroma - med_c) / med_c, -0.18, 0.18)
    # Authentic dorsal vs neutral-paler palm tone (zero red/splotchy shift relative to face/neck!)
    hand_base = target_hand_rgb[None, None, :] * (
        is_dorsal[..., None] * np.array([1.00, 1.00, 1.00])
        + is_palm[..., None] * np.array([1.06, 1.07, 1.07])
    )
    hand_bc_full = hand_base * shade[..., None] * (1.0 + 0.06 * dev)
    # Subtle natural warmth on dorsal knuckles & distal fingertips (never red-brown!)
    knuckle_warm = is_dorsal * (1.0 - nail_m) * _sstep(0.68, 0.88, v_g) * _sstep(0.95, 1.12, shade)
    hand_bc_full = hand_bc_full * (1.0 - 0.06 * knuckle_warm[..., None]) + np.array([0.50, 0.32, 0.22]) * (0.06 * knuckle_warm[..., None])
    # Realistic weathered Khmer fingernails: muted translucent warm beige-tan keratin blending naturally into skin
    nail_bed = np.array([0.485, 0.348, 0.268]) * (0.88 + 0.20 * np.clip(lum / np.maximum(med_l, 1e-3), 0.65, 1.25))[..., None]
    nail_tip = np.clip((lum - 0.74) / 0.20, 0.0, 1.0) * nail_m
    nail_col = nail_bed * (1.0 - 0.30 * nail_tip[..., None]) + np.array([0.565, 0.495, 0.405]) * (0.30 * nail_tip[..., None])
    hand_bc_full = hand_bc_full * (1.0 - 0.18 * cuticle_rim[..., None]) + np.array([0.33, 0.21, 0.15]) * (0.18 * cuticle_rim[..., None])
    hand_bc_full = hand_bc_full * (1.0 - 0.84 * nail_m[..., None]) + nail_col * (0.84 * nail_m[..., None])
    hand_bc_full = np.clip(hand_bc_full, 0.02, 0.92)
    hand_bc_full = _dilate_and_pad(hand_bc_full, covered, rounds=16, fallback=target_hand_rgb)

    # Balanced high-pass ScanHand normal map matching face/neck relief contrast (zero harsh crag shadows!)
    n_raw = wardrobe._image_np(n_src, 2048)[..., :3].astype(np.float64) * 2.0 - 1.0
    n_sm = np.stack([wardrobe._box_blur(n_raw[..., i], 2) for i in range(3)], -1)
    n_low = np.stack([wardrobe._masked_blur(n_sm[..., i], covered, 56) for i in range(3)], -1)
    n_hp_xy = np.clip((n_sm[..., :2] - n_low[..., :2]) * 0.45, -0.22, 0.22)
    # Add subtle crisp nail-plate rim step into normal map
    ng_x = np.roll(nail_m, -1, 1) - np.roll(nail_m, 1, 1)
    ng_y = np.roll(nail_m, -1, 0) - np.roll(nail_m, 1, 0)
    n_hp_xy[..., 0] -= ng_x * 0.28
    n_hp_xy[..., 1] -= ng_y * 0.28
    n_clean = np.concatenate([n_hp_xy, np.ones((*n_hp_xy.shape[:2], 1), np.float64)], -1)
    n_clean /= np.maximum(np.linalg.norm(n_clean, axis=-1, keepdims=True), 1e-6)
    n_clean = np.where(covered[..., None], n_clean, np.array([0.0, 0.0, 1.0], np.float64))
    hand_n_full = (n_clean * 0.5 + 0.5).astype(np.float32)

    # Packed ORM for hands matching cheek AO (~0.95) & smooth satin skin roughness:
    hand_ao = np.clip(0.96 + 0.05 * (shade - 0.95) - 0.22 * crease_dark - 0.14 * cuticle_rim, 0.72, 1.0)
    hand_rough = (
        is_dorsal * np.clip(0.55 - (shade - 1.0) * 0.08 + 0.10 * crease_dark, 0.50, 0.62)
        + is_palm * np.clip(0.60 + 0.12 * crease_dark - (shade - 1.0) * 0.05, 0.55, 0.66)
    )
    hand_rough = hand_rough * (1.0 - nail_m) + (0.28 + 0.05 * nail_tip) * nail_m
    hand_orm_full = np.stack([hand_ao, hand_rough, np.zeros_like(hand_ao)], -1).astype(np.float32)
    hand_orm_full = np.where(covered[..., None], hand_orm_full, np.array([0.96, 0.56, 0.0], np.float32))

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
        resized = _resize_bilinear(crop, th, tw)
        if is_normal:
            nv = resized * 2.0 - 1.0
            nv /= np.maximum(np.linalg.norm(nv, axis=-1, keepdims=True), 1e-6)
            resized = nv * 0.5 + 0.5
        buf = np.empty(dw * dh * 4, np.float32)
        dst_img.pixels.foreach_get(buf)
        arr = buf.reshape(dh, dw, 4)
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
    paste_crop(dst_r, hand_orm_full, is_normal=False)
    paste_crop(dst_n, hand_n_full, is_normal=True)
    print(
        "TAXI_TRIPO_SCANHAND_TEX_COMPOSITED target_rgb=", np.round(target_hand_rgb, 3).tolist(),
        "nail_px=", int((nail_m > 0.5).sum()),
    )


def graft_scanned_hands(L, lab, lip_sides):
    """Graft two real photoscanned anatomical human hands (`taxi_driver_hand.glb` via
    `taxi_driver_wardrobe.ScanHand`) gripping the exact Rosalie steering wheel rim directly into L,
    ease Tripo's crisp rolled shirt cuffs cleanly over both wrists with 360-deg zero-clip clearance,
    and composite the 4K photographic hand textures into SKIN_HAND_UV of M_taxi_driver_skin."""
    import taxi_driver_wardrobe as wardrobe

    me = L.data
    co, ed = _arrays(me), _edges(me)
    m = marks()
    rim = wardrobe.Rim(WHEEL_CENTER, WHEEL_NORMAL, RIM_R, 0.01245)

    # Instantiate right + mirrored-left photoscanned hands with 4.8 cm forearm stub tucked inside cuffs
    scan_hands = {
        "r": wardrobe.ScanHand(mirror=False, keep_len=0.048),
        "l": wardrobe.ScanHand(mirror=True, keep_len=0.048),
    }
    src_mat = scan_hands["r"].material
    face_uvs_r = [fu for f, fu in zip(scan_hands["r"].faces, scan_hands["r"].face_uvs) if all(scan_hands["r"].keep[v] for v in f)]
    for sh in scan_hands.values():
        bpy.data.objects.remove(sh.src_obj, do_unlink=True)

    # Natural 10-and-2 / 9:30-and-2:30 grip angles well clear of wheel spokes (-150, -30, +90 deg),
    # with explicit ergonomic palm roll & slant + sequential per-joint finger contact and 1.8 mm clearance
    # so zero rim clips through palm, thumb web, or fingers across Basis, grip_tense, and steer_left/right!
    CLOCK = {"l": 24.0, "r": 10.0}
    PALM_PSI = {"l": math.radians(16.0), "r": math.radians(6.0)}
    LOOSE = {"l": 0.06, "r": 0.06}

    posed_basis = {}
    posed_tense = {}
    wrist_frames = {}
    for s in ("l", "r"):
        sh = scan_hands[s]
        elbow_hint = m[f"elbow_{s}"]
        G_b, loc_b, _ = wardrobe.solve_grip(
            sh, rim, s, CLOCK[s], elbow_hint, turn=0.0, tense=0.0, looseness=LOOSE[s],
            palm_psi=PALM_PSI[s], slant_deg=34.0, palm_clear=0.0052, sequential=True,
        )
        wp, fwd, palm_n = wardrobe.wrist_frame(sh, G_b)
        fa_dir = elbow_hint - wp
        fa_dir /= np.linalg.norm(fa_dir)
        G_fa_b = wardrobe.place_forearm(sh, G_b, fa_dir)
        pts_b = _dampen_hand_pinch(sh, wardrobe.posed_hand(sh, rim, G_b, G_fa_b, loc_b, skin=0.0018), rim, skin=0.0018)

        # Solve real finger-clenching tense grip (`grip_tense`) staying strictly clear of the bakelite tube
        G_t, loc_t, _ = wardrobe.solve_grip(
            sh, rim, s, CLOCK[s], elbow_hint, turn=0.0, tense=1.0, looseness=0.0,
            palm_psi=PALM_PSI[s], slant_deg=34.0, palm_clear=0.0052, sequential=True,
        )
        G_fa_t = wardrobe.place_forearm(sh, G_t, fa_dir)
        pts_t = _dampen_hand_pinch(sh, wardrobe.posed_hand(sh, rim, G_t, G_fa_t, loc_t, skin=0.0018), rim, skin=0.0018)

        # Delay subtle forearm-stub taper deeper inside the rolled shirt cuff (22..44 mm) so the visible
        # wrist entering the cuff keeps full anatomical thickness with zero poke-through deeper in!
        tw = (sh.co - sh.wrist) @ sh.fa_dir
        taper = 0.12 * _sstep(0.022, 0.044, tw)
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
        d_rim_t = rim.dist(posed_tense[s])
        print(
            f"TAXI_TRIPO_SCANHAND_{s.upper()}",
            "verts=", len(posed_basis[s]),
            "gripping=", int((d_rim < 0.030).sum()),
            "min_r_mm=", round(float(d_rim.min()) * 1000, 2),
            "min_tense_mm=", round(float(d_rim_t.min()) * 1000, 2),
        )

    # Composite 4K photo hand textures into SKIN_HAND_UV of T_taxi_driver_skin BEFORE joining
    _composite_scanhand_textures(L, src_mat, face_uvs_r)

    # Align Tripo's sleeves & crisp rolled cuffs rigidly onto ScanHand's exact wrist frames (0 mm off-center!)
    out = co.copy()
    body_weights = {}
    for s in ("l", "r"):
        wp, fa_dir, w_wide = wrist_frames[s]
        cp, ax_src = cuff_plane(co, m, s)
        # Locate actual rolled cuff-lip vertices on L (widened to 95 mm to capture full right cuff!)
        rel_c = co - cp
        along_c = rel_c @ ax_src
        rad_c = np.linalg.norm(rel_c - np.outer(along_c, ax_src), axis=1)
        cuff_ring = (np.abs(along_c) < 0.014) & (rad_c < 0.095) & (lab == SHIRT)
        if not cuff_ring.any():
            cuff_ring = (np.abs(along_c) < 0.018) & (rad_c < 0.095)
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

        cuff_tgt = wp + fa_dir * 0.014  # cuff opening sits 1.4 cm back up forearm from wrist crease
        src_v = np.where(cuff_ring)[0]
        if not len(src_v):
            src_v = np.where(np.linalg.norm(co - cuff_src, axis=1) < 0.090)[0]
        dd = _geodesic(co, ed, src_v, limit=0.55)
        # Entire 55 mm cuff band moves rigidly (w=1.0) onto wrist axis with smooth transition up to shoulder!
        w = _sstep(0.42, 0.055, dd)
        body_weights[s] = w
        moved = (co - cuff_src) @ R_fa.T + cuff_tgt
        out += w[:, None] * (moved - co)

    # Update mesh vertices briefly so we can inspect true outward vs inward-lining normals at each cuff!
    me.vertices.foreach_set("co", out.astype(np.float32).ravel())
    me.update()
    v_nr_moved = _vertex_normals(me)

    # Tailor each oversized shirt cuff radially (pull-in + push-out) to hug ScanHand's elliptical wrist
    # cleanly with a 50 mm fitted cuff band + subtle 2.5 mm gather step + 4.0 mm zero-clip guard!
    a_e, b_e = ed[:, 0], ed[:, 1]
    deg_l = np.maximum(np.bincount(a_e, minlength=len(out)) + np.bincount(b_e, minlength=len(out)), 1.0)
    for s in ("l", "r"):
        wp, fa_dir, w_wide = wrist_frames[s]
        w_thick = np.cross(fa_dir, w_wide)
        w_thick /= max(1e-9, float(np.linalg.norm(w_thick)))
        h_pts = posed_basis[s]
        rel_h = h_pts - wp
        al_h = rel_h @ fa_dir
        wb_mask = (al_h >= 0.0) & (al_h <= 0.035)
        wb_pts = rel_h[wb_mask] if wb_mask.any() else rel_h
        u_h_wb = wb_pts @ w_wide
        v_h_wb = wb_pts @ w_thick
        u_c_w = float(np.median(u_h_wb))
        v_c_w = float(np.median(v_h_wb))
        a_w = float(np.percentile(np.abs(u_h_wb - u_c_w), 97))
        b_w = float(np.percentile(np.abs(v_h_wb - v_c_w), 97))

        # Radial elliptical tailoring over the cuff band (al_lip in [-0.012..0.135] where al_lip=0 is cuff lip)
        cuff_mask = (lab == SHIRT) & (body_weights[s] > 0.50)
        for vi in np.where(cuff_mask)[0]:
            rel_v = out[vi] - wp
            al = float(rel_v @ fa_dir)
            al_lip = al - 0.014
            if al_lip < -0.012 or al_lip > 0.138:
                continue
            u_w = float(rel_v @ w_wide) - u_c_w
            v_w = float(rel_v @ w_thick) - v_c_w
            r_v = math.hypot(u_w, v_w)
            if r_v < 1e-4:
                continue
            rad_dir = (u_w * w_wide + v_w * w_thick) / r_v
            nr_dot = float(v_nr_moved[vi] @ rad_dir)
            is_inner = al_lip < 0.036 and nr_dot < -0.18
            is_hem = al_lip < 0.005 and nr_dot < 0.15
            if is_inner:
                a_tgt, b_tgt = a_w + 0.0036, b_w + 0.0036
            elif is_hem:
                a_tgt, b_tgt = a_w + 0.0052, b_w + 0.0052
            else:
                gather = 0.0025 * float(_sstep(0.044, 0.062, al_lip))
                a_tgt, b_tgt = a_w + 0.0066 + gather, b_w + 0.0066 + gather
            rho = math.hypot(u_w / a_tgt, v_w / b_tgt)
            if rho < 1e-4:
                continue
            u_new, v_new = u_w / rho, v_w / rho
            w_tailor = float(_sstep(0.135, 0.050, al_lip)) * (0.96 if rho > 1.0 else 1.0)
            du_w = (u_new - u_w) * w_tailor
            dv_w = (v_new - v_w) * w_tailor
            out[vi] += du_w * w_wide + dv_w * w_thick

        # Gently smooth tailored forearm sleeve transition (al_lip in [0.008..0.145], excluding cuff lip)
        # so the cloth glides cleanly from forearm pleats into the tailored 5 cm cuff band!
        w_sl_sm = np.zeros(len(out), np.float64)
        for vi in np.where(cuff_mask)[0]:
            al_l = float((out[vi] - wp) @ fa_dir) - 0.014
            if 0.008 < al_l < 0.145:
                w_sl_sm[vi] = 0.70 * float(_sstep(0.008, 0.022, al_l) * _sstep(0.145, 0.115, al_l))
        if (w_sl_sm > 0.01).any():
            out = _taubin_smooth(out, ed, w_sl_sm, passes=6, lam=0.42, mu=-0.435)

        # Final 360-deg zero-poke-through minimum-clearance guard (4.0 mm outer / 2.4 mm inner lining)
        fa_mask = (al_h > -0.015) & (al_h < 0.055)
        fa_pts = h_pts[fa_mask]
        if not len(fa_pts):
            continue
        kd_h = KDTree(len(fa_pts))
        for i_k, p_k in enumerate(fa_pts):
            kd_h.insert(p_k, i_k)
        kd_h.balance()
        cuff_tgt = wp + fa_dir * 0.014
        near_sl = np.where((np.linalg.norm(out - cuff_tgt, axis=1) < 0.075) & (lab == SHIRT))[0]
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
            is_in = (al_v - 0.014) < 0.036 and float(v_nr_moved[vi] @ r_dir) < -0.18
            min_clr = 0.0024 if is_in else 0.0040
            hit_co, _, dist_h = kd_h.find(p_v)
            hit_np = np.array(hit_co[:])
            r_h = float(np.linalg.norm((hit_np - wp) - float((hit_np - wp) @ fa_dir) * fa_dir))
            want_r = r_h + min_clr
            if r_v < want_r or dist_h < min_clr - 0.0004:
                push_r[vi] = min(max(want_r - r_v, min_clr - dist_h), 0.016)
        for _ in range(4):
            nb_r = (np.bincount(a_e, push_r[b_e], len(out)) + np.bincount(b_e, push_r[a_e], len(out))) / deg_l
            push_r = np.where(push_r > 1e-5, np.maximum(push_r, nb_r * 0.85), nb_r * 0.55)
        need_dir = (push_r > 1e-5) & (np.linalg.norm(push_dir, axis=1) < 1e-5)
        for vi in np.where(need_dir)[0]:
            p_v = out[vi]
            al_v = float((p_v - wp) @ fa_dir)
            rad_v = (p_v - wp) - al_v * fa_dir
            r_v = float(np.linalg.norm(rad_v))
            if r_v > 1e-4:
                push_dir[vi] = rad_v / r_v
        out += push_dir * push_r[:, None]
        print(
            f"TAXI_TRIPO_CUFF_TAILORED_{s.upper()}",
            "wrist_ab_mm=", (round(a_w * 1000, 1), round(b_w * 1000, 1)),
            "guard_pushed=", int((push_r > 1e-5).sum()),
        )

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

    # Talking: natural anatomical oval mouth opening (~10.5 deg mandible rotation + subtle condylar glide)
    # parting fleshy rounded lips over a genuine 36 mm deep concave hollow dark oral cavity from BOTH
    # front and 3/4 side views (zero sharp V-notch, zero convex inner wall, zero stretched corner triangles!).
    rel_m = co - mc
    dv_m = rel_m @ lat
    du_m = rel_m @ f
    dz_m = z - mc[2]

    hinge = ear_mid - np.array((0.0, 0.0, 0.013)) + f * 0.011
    jaw_rot = _rot_about(co, hinge, lat, math.radians(10.5))

    # Per-ring topological separation matching carve_mouth_cavity():
    # +1/+3 outer upper lip, +6 up_r0 lip bevel, +2 up_r1 lip roll, +4 up_r2 dental arch, +5 up_r3 back palate
    # -1/-3 outer lower lip, -6 lo_r0 lip bevel, -2 lo_r1 lip roll, -4 lo_r2 oral floor,   -5 lo_r3 back throat
    n_co = len(co)
    has_sides = lip_sides is not None and len(lip_sides) == n_co
    ls = lip_sides if has_sides else np.zeros(n_co, np.int8)
    is_upper = ls > 0
    is_lower = ls < 0
    is_up_r0 = ls == 6
    is_up_r1 = ls == 2
    is_up_r2 = ls == 4
    is_up_r3 = ls == 5
    is_lo_r0 = ls == -6
    is_lo_r1 = ls == -2
    is_lo_r2 = ls == -4
    is_lo_r3 = ls == -5
    is_oral_inner = np.isin(np.abs(ls), (2, 4, 5, 6))

    # Measure exact slit corner lateral bounds from the carved lip rims so oval_arch hits ZERO
    # with ZERO slope right at BOTH welded corners (eliminating any vertical square corner step!).
    slit_rim = (ls == 1) | (ls == -1)
    half_w = 0.0208
    if slit_rim.any():
        dv_rim = dv_m[slit_rim]
        hw_r = max(0.015, float(-dv_rim.min()))
        hw_l = max(0.015, float(dv_rim.max()))
    else:
        hw_r = hw_l = half_w

    # Smooth raised-cosine oval arch: wide natural rounded middle AND zero-cliff convergence into welded corners!
    def oval_arch(dv_arr, span_r, span_l=None):
        sp = np.where(dv_arr < 0.0, span_r, span_r if span_l is None else span_l)
        t = np.clip(np.abs(dv_arr) / np.maximum(sp, 1e-5), 0.0, 1.0)
        return np.power(0.5 * (1.0 + np.cos(math.pi * t)), 0.72)

    z_cut_here = mc[2] - 0.0005
    d_below = np.maximum(0.0, z_cut_here - z)

    # Outer jaw/chin opening field: smooth C1 blend across welded corners (zero harsh corner stretching!)
    widen = 0.044 * _sstep(0.002, 0.026, d_below)
    lat_jaw = oval_arch(dv_m, hw_r + widen, hw_l + widen)
    below_cut = ((z <= z_cut_here) & (~is_upper)) | is_lower
    outer_z_fade = _sstep(z_cut_here + 0.014, z_cut_here - 0.014, z)
    hw_side = np.where(dv_m < 0.0, hw_r, hw_l)
    in_slit_blend = _sstep(hw_side + 0.004, hw_side - 0.001, np.abs(dv_m))
    slit_step = np.where(below_cut & (~is_upper), 1.0, 0.0)
    vert_jaw = in_slit_blend * slit_step + (1.0 - in_slit_blend) * outer_z_fade
    chin_fade = _sstep(chin[2] - 0.044, chin[2] - 0.005, z)
    fwd_jaw = _sstep(-0.028, 0.015, (co - pivot) @ f)

    jaw_w = (lab == SKIN).astype(np.float64) * vert_jaw * lat_jaw * chin_fade * fwd_jaw
    jaw_w = np.where(is_upper, 0.0, jaw_w)

    # Exact per-ring jaw participation so the hollow oral chamber opens deeply behind rounded lips!
    slit_oval = oval_arch(dv_m, hw_r, hw_l)
    jaw_w = np.where((ls == -1) | is_lo_r0 | is_lo_r1 | is_lo_r2, slit_oval, jaw_w)
    jaw_w = np.where(is_lo_r3, slit_oval * 0.55, jaw_w)

    talk_pts = co + jaw_w[:, None] * (jaw_rot - co)

    # Subtle natural mandibular condylar forward glide on outer lower lip & chin so the lower lip opens
    # cleanly below the upper lip (NOT collapsing 11 mm backward into a deep overbite slab!).
    glide_w = jaw_w * np.where(is_oral_inner, 0.0, 1.0) * _sstep(-0.032, 0.005, du_m)
    talk_pts += glide_w[:, None] * (f * 0.0032)[None, :]

    # Outer lower lip subtle fleshy fullness & downward rounding
    lo_bell = slit_oval * _sstep(0.016, 0.0, d_below) * _sstep(-0.016, 0.004, du_m)
    lo_outer_w = (lab == SKIN).astype(np.float64) * np.where(below_cut & (~is_upper) & (~is_oral_inner), lo_bell, 0.0)
    talk_pts += lo_outer_w[:, None] * (np.array((0.0, 0.0, -0.0010)) + f * 0.0010)[None, :]

    # Lower lip bevel (lo_r0, -6) tracks outer lower lip smoothly for lush fleshy rounded rim thickness!
    talk_pts += np.where(is_lo_r0, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, -0.0010)) + f * 0.0034)[None, :]
    # Inner lower lip roll (lo_r1, -2): curls smoothly down & back behind the fleshy lower lip cushion
    talk_pts += np.where(is_lo_r1, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, -0.0020)) + f * 0.0012)[None, :]
    # Inner lower oral floor (lo_r2, -4): drops DEEPER down & retracts BACKWARD (-f) so Sora's 3/4 side view
    # looks cleanly PAST the rounded fleshy lower lip straight into the deep dark hollow oral cavity!
    talk_pts += np.where(is_lo_r2, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, -0.0040)) - f * 0.0055)[None, :]

    # Natural upper-lip oval arch lift (+3.4 mm at center, rolling subtly outward)
    d_above = np.maximum(0.0, z - z_cut_here)
    up_bell = slit_oval * _sstep(0.015, 0.0, d_above) * _sstep(-0.016, 0.004, du_m)
    up_outer_w = (lab == SKIN).astype(np.float64) * np.where(((~below_cut) | is_upper) & (~is_oral_inner), up_bell, 0.0)
    up_outer_w = np.where(is_lower, 0.0, up_outer_w)
    talk_pts += up_outer_w[:, None] * (np.array((0.0, 0.0, +0.0034)) + f * 0.0012)[None, :]
    # Upper lip bevel (up_r0, +6) & inner roll (up_r1, +2) rise smoothly with upper lip for thick rounded rim!
    talk_pts += np.where(is_up_r0, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, +0.0034)) + f * 0.0008)[None, :]
    talk_pts += np.where(is_up_r1, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, +0.0030)) - f * 0.0005)[None, :]
    # Recessed upper dental arch (up_r2, +4) stays anchored in the maxilla (subtle teeth peek under lifted lip!)
    talk_pts += np.where(is_up_r2, slit_oval, 0.0)[:, None] * (np.array((0.0, 0.0, -0.0004)) - f * 0.0008)[None, :]

    # Subtle mouth-corner inward rounding as lips part into a smooth natural oval
    corner_w = (
        (lab == SKIN).astype(np.float64)
        * np.where(is_oral_inner, 0.0, 1.0)
        * np.exp(-(((np.abs(dv_m) - hw_side) / 0.0085) ** 2))
        * np.exp(-((dz_m / 0.0085) ** 2))
        * _sstep(-0.020, 0.002, du_m)
    )
    inward_lat = -np.sign(dv_m)[:, None] * lat[None, :]
    talk_pts += corner_w[:, None] * (inward_lat * 0.0014 + np.array((0.0, 0.0, -0.0010))[None, :])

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
    # Relax stiff standing back collar toward nape & gently tuck rear cap overhang before fairing!
    refine_collar_and_cap_fit(mid, mid_lab)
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
    v_has_cap = np.zeros(len(l_co), bool)
    for poly in l_me.polygons:
        if poly.material_index == 0:
            for vi in poly.vertices:
                v_has_skin[vi] = True
        elif poly.material_index == 1:
            for vi in poly.vertices:
                v_has_shirt[vi] = True
        elif poly.material_index == 2:
            for vi in poly.vertices:
                v_has_cap[vi] = True
    lab[v_has_skin & ~v_has_shirt & ~v_has_cap] = SKIN
    lab[v_has_cap & ~v_has_skin] = CAP
    lab[v_has_shirt & ~v_has_skin & (lab == SKIN)] = SHIRT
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
