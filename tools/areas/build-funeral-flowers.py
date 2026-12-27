"""The funeral's flowers, upgraded to Episode 2's photorealistic macro photo-flower style (December 2026).

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-funeral-flowers.py
    node tools/optimize-assets.mjs ep1/funeral_flowers.glb

Single 2048×2048 RGBA atlas (`M_funeral_flowers`, alpha-cutout MASK 0.38):
  - Top-left 1024×1024 (u: 0..0.5, v: 0.5..1.0): Ep2 `wreath_botanical` chrysanthemum/marigold/fern ring
  - Top-right 4×512×512 (u: 0.5..1.0, v: 0.5..1.0): Ep2 `marigold_bloom_a`, `marigold_bloom_b`,
    `jasmine_cluster`, and `marigold_leaf` macro cutouts
  - Bottom half 2048×1024 (u: 0..1.0, v: 0..0.5): existing `funeral_petals.Sheet` cells (ribbons,
    banana leaves, stems, pods, straw, fallen petals)

Every object is modelled about its own origin and put in its place by
src/episodes/ep1/village/FuneralProps.ts. Blender metres, the mourners at -Y.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import start  # noqa: E402
from funeral_petals import COLS, ROWS, Bunch, Sheet  # noqa: E402

OUT = os.path.join(ROOT, "public/assets/ep1/funeral_flowers.glb")
PHOTO_DIR = os.path.join(ROOT, "art-source/textures/ep2/shop_pbr")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
scene = start()

# Blender bottom-up UV rects (u0, v0, u1, v1) inside the single 2048×2048 RGBA atlas.
PHOTO_RECTS = {
    "wreath": (0.0, 0.5, 0.5, 1.0),
    "marigold_a": (0.5, 0.75, 0.75, 1.0),
    "marigold_b": (0.75, 0.75, 1.0, 1.0),
    "jasmine": (0.5, 0.5, 0.75, 0.75),
    "leaf": (0.75, 0.5, 1.0, 0.75),
}


def load_rgba_tile(filename, w, h, has_alpha=False):
    path = os.path.join(PHOTO_DIR, filename)
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = "sRGB" if has_alpha or filename.endswith("_BC.png") else "Non-Color"
    if img.size[0] != w or img.size[1] != h:
        img.scale(w, h)
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    return buf.reshape((h, w, 4))


def build_atlas_material():
    S = 2048
    sheet = Sheet(S)
    dx, dy = np.zeros((S, S)), np.zeros((S, S))
    for c in range(COLS):
        for r in range(ROWS):
            sl = (slice(r * sheet.h, (r + 1) * sheet.h), slice(c * sheet.w, (c + 1) * sheet.w))
            gy, gx = np.gradient(sheet.height[sl])
            dx[sl], dy[sl] = gx, gy
    k = 2.2 * S / 1024
    sheet_n = np.stack([-dx * k, -dy * k, np.ones((S, S))], -1)
    sheet_n /= np.linalg.norm(sheet_n, axis=-1, keepdims=True)
    sheet_n = sheet_n * 0.5 + 0.5
    sheet_orm = np.stack([np.ones((S, S)), np.clip(sheet.rough, 0.05, 1), np.zeros((S, S))], -1)

    bc = np.ones((S, S, 4), dtype=np.float32)
    nm = np.zeros((S, S, 4), dtype=np.float32)
    nm[..., 0] = 0.5
    nm[..., 1] = 0.5
    nm[..., 2] = 1.0
    nm[..., 3] = 1.0
    orm = np.ones((S, S, 4), dtype=np.float32)
    orm[..., 1] = 0.72
    orm[..., 2] = 0.0

    # Bottom half: existing painted funeral petals/leaves/ribbon cells scaled 2× vertically.
    bc[:1024, :, :3] = sheet.colour.reshape((1024, 2, S, 3)).mean(axis=1)
    bc[:1024, :, 3] = 1.0
    n_lo = sheet_n.reshape((1024, 2, S, 3)).mean(axis=1)
    nm[:1024, :, :3] = n_lo
    orm[:1024, :, :3] = sheet_orm.reshape((1024, 2, S, 3)).mean(axis=1)

    # Top half: Episode 2 photorealistic alpha-cutout macro flower photography.
    placements = (
        ("wreath_botanical", 0, 1024, 1024, 1024, True),
        ("marigold_bloom_a", 1024, 1536, 512, 512, True),
        ("marigold_bloom_b", 1536, 1536, 512, 512, True),
        ("jasmine_cluster", 1024, 1024, 512, 512, True),
        ("marigold_leaf", 1536, 1024, 512, 512, True),
    )
    for stem, x0, y0, tw, th, keep_alpha in placements:
        tile_bc = load_rgba_tile(f"{stem}_BC.png", tw, th, has_alpha=keep_alpha)
        if stem == "wreath_botanical":
            yy, xx = np.mgrid[0:th, 0:tw]
            rr = np.hypot((xx + 0.5) / tw - 0.5, (yy + 0.5) / th - 0.5)
            luma = tile_bc[..., :3].max(axis=-1)
            inner_mask = np.clip((luma - 0.045) / 0.075, 0.0, 1.0)
            tile_bc[..., 3] = np.where(rr < 0.23, tile_bc[..., 3] * inner_mask, tile_bc[..., 3])
        # Subtle funeral-night warmth/restraint without muddying the crisp Ep2 photography.
        tile_bc[..., :3] = np.clip(tile_bc[..., :3] * np.array([0.94, 0.91, 0.86], dtype=np.float32), 0, 1)
        bc[y0:y0 + th, x0:x0 + tw] = tile_bc
        tile_n = load_rgba_tile(f"{stem}_N.jpg", tw, th)
        nm[y0:y0 + th, x0:x0 + tw, :3] = tile_n[..., :3]
        tile_orm = load_rgba_tile(f"{stem}_ORM.jpg", tw, th)
        orm[y0:y0 + th, x0:x0 + tw, :3] = tile_orm[..., :3]

    images = []
    for kind, data, colour in (("BC", bc, True), ("N", nm, False), ("ORM", orm, False)):
        img = bpy.data.images.new(f"T_funeral_flowers_{kind}", S, S, alpha=(kind == "BC"), float_buffer=False)
        if not colour:
            img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(np.clip(data, 0, 1).astype(np.float32).ravel())
        img.pack()
        images.append(img)

    mat = bpy.data.materials.new("M_funeral_flowers")
    mat.use_nodes = True
    mat.use_backface_culling = False
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
        mat.alpha_threshold = 0.38
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    tex_bc, tex_n, tex_orm = (nodes.new("ShaderNodeTexImage") for _ in range(3))
    tex_bc.image, tex_n.image, tex_orm.image = images
    links.new(tex_bc.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex_bc.outputs["Alpha"], bsdf.inputs["Alpha"])
    sep, nn = nodes.new("ShaderNodeSeparateColor"), nodes.new("ShaderNodeNormalMap")
    links.new(tex_orm.outputs["Color"], sep.inputs[0])
    links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    links.new(tex_n.outputs["Color"], nn.inputs["Color"])
    links.new(nn.outputs[0], bsdf.inputs["Normal"])
    return mat


def frame_of(normal, twist=0.0):
    n = Vector(normal).normalized()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.92 else Vector((1, 0, 0))
    x = ref.cross(n).normalized()
    y = n.cross(x).normalized()
    if twist:
        c, s = math.cos(twist), math.sin(twist)
        x, y = x * c + y * s, -x * s + y * c
    return Matrix((
        (x.x, y.x, n.x, 0.0),
        (x.y, y.y, n.y, 0.0),
        (x.z, y.z, n.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))


class PhotoBunch(Bunch):
    """Extends `Bunch` to pack existing cells into v=[0..0.5] and Ep2 photo cutouts into v=[0.5..1.0]."""

    def patch(self, verts, faces, cell, uvs, shade=None):
        start_uv = len(self.uv)
        super().patch(verts, faces, cell, uvs, shade=shade)
        for i in range(start_uv, len(self.uv)):
            u, v = self.uv[i]
            self.uv[i] = (u, v * 0.5)

    def photo_patch(self, verts, faces, rect_name, uvs, shade=None):
        u0, v0, u1, v1 = PHOTO_RECTS[rect_name]
        base = len(self.v)
        self.v.extend(tuple(p) for p in verts)
        self.uv.extend((u0 + u * (u1 - u0), v0 + v * (v1 - v0)) for u, v in uvs)
        self.tint.extend([self.shade if shade is None else shade] * len(verts))
        self.f.extend(tuple(base + i for i in f) for f in faces)

    def cup(self, xf, radius, rect_name, cup_depth=0.008, segs=8, shade=None):
        verts = [xf @ Vector((0.0, 0.0, cup_depth))]
        uvs = [(0.5, 0.5)]
        for k in range(segs):
            a = k * math.tau / segs
            verts.append(xf @ Vector((math.cos(a) * radius, math.sin(a) * radius, -cup_depth * 0.35)))
            uvs.append((0.5 + 0.48 * math.cos(a), 0.5 + 0.48 * math.sin(a)))
        faces = [(0, 1 + k, 1 + (k + 1) % segs) for k in range(segs)]
        self.photo_patch(verts, faces, rect_name, uvs, shade=shade)

    def photo_marigold(self, pos, normal, radius=0.036, variant=0, with_leaf=False):
        rot = Matrix.Translation(Vector(pos)) @ frame_of(normal, variant * 0.87)
        rect = "marigold_a" if (variant % 2 == 0) else "marigold_b"
        sh = self.shade
        self.cup(rot, radius, rect, cup_depth=radius * 0.28, segs=8, shade=sh)
        # Gently angled recessed cups add volumetric fullness without a dark X-crease across the front face
        back = rot @ Matrix.Translation((0.0, 0.0, -radius * 0.14))
        self.cup(back @ Matrix.Rotation(0.64, 4, "X") @ Matrix.Rotation(0.7, 4, "Z"),
                 radius * 0.9, rect, cup_depth=radius * 0.16, segs=8, shade=sh * 0.94)
        self.cup(back @ Matrix.Rotation(0.64, 4, "Y") @ Matrix.Rotation(1.9, 4, "Z"),
                 radius * 0.9, rect, cup_depth=radius * 0.16, segs=8, shade=sh * 0.92)
        if with_leaf:
            leaf_xf = rot @ Matrix.Translation((0.0, 0.0, -radius * 0.24)) @ Matrix.Rotation(variant * 1.1, 4, "Z")
            self.cup(leaf_xf, radius * 1.24, "leaf", cup_depth=-radius * 0.12, segs=8, shade=sh * 0.9)

    def photo_jasmine(self, pos, normal, radius=0.026, seed=0.0):
        rot = Matrix.Translation(Vector(pos)) @ frame_of(normal, seed)
        sh = self.shade
        self.cup(rot, radius, "jasmine", cup_depth=radius * 0.22, segs=8, shade=sh)
        self.cup(rot @ Matrix.Rotation(0.95, 4, "X") @ Matrix.Rotation(1.2, 4, "Z"),
                 radius * 0.86, "jasmine", cup_depth=radius * 0.14, segs=8, shade=sh * 0.95)

    def photo_wreath_ring(self, layer_y, r_scale=1.0, tall=1.12, dome=0.032, n_seg=32, shade=1.0):
        # Contoured hollow oval ring mapped to `wreath_botanical`'s floral annulus; inner edge tucks
        # cleanly behind the wooden portrait frame with zero air gap between frame and flowers.
        rings = (
            (0.175 * r_scale, 0.175, layer_y + 0.012),
            (0.265 * r_scale, 0.305, layer_y - dome),
            (0.365 * r_scale, 0.415, layer_y - dome * 0.65),
            (0.455 * r_scale, 0.495, layer_y + 0.014),
        )
        verts, uvs = [], []
        for rr, uv_r, ry in rings:
            for k in range(n_seg):
                a = k * math.tau / n_seg
                wob = 0.009 * math.sin(a * 7.0 + layer_y * 45.0)
                verts.append((math.cos(a) * rr, ry + wob, math.sin(a) * rr * tall))
                uvs.append((0.5 + math.cos(a) * uv_r, 0.5 + math.sin(a) * uv_r))
        faces = []
        for ri in range(len(rings) - 1):
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                a = ri * n_seg + k
                b = ri * n_seg + kn
                c = (ri + 1) * n_seg + kn
                d = (ri + 1) * n_seg + k
                faces.append((a, b, c, d))
        self.photo_patch(verts, faces, "wreath", uvs, shade=shade)


material = build_atlas_material()
built = []


def done(bunch, **how):
    built.append(bunch.build(material, **how))


def sag(points, n):
    """A bent stem through a few points."""
    pts = [Vector(p) for p in points]
    out = []
    for i in range(n + 1):
        t = i / n * (len(pts) - 1)
        k = min(len(pts) - 2, int(t))
        f = t - k
        a, b, c, d = pts[max(0, k - 1)], pts[k], pts[k + 1], pts[min(len(pts) - 1, k + 2)]
        out.append(0.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return out


# ------------------------------------------------------------------ the wreath
def wreath():
    """Round Sok's picture, its middle at the origin: snug oval hugging the stepped wooden
    portrait frame (0.408 by 0.508 m) with zero gap between frame and flowers."""
    w = PhotoBunch("fu_wreath_flowers", 777)
    rng = w.rng
    R, TALL = 0.285, 1.18

    def on(a, r, y):
        return Vector((math.cos(a) * r, y, math.sin(a) * r * TALL))

    # Solid dark straw backing rings right behind the portrait backboard & touching the easel crossbar
    w.tube([on(math.tau * j / 40, R, 0.012) for j in range(41)], 0.028, "straw", 8)
    w.tube([on(math.tau * j / 36, 0.235, 0.016) for j in range(37)], 0.022, "straw", 8)

    # Three contoured Ep2 photorealistic chrysanthemum/marigold/fern botanical cutout rings flush with frame
    w.photo_wreath_ring(-0.018, r_scale=1.02, tall=TALL, dome=0.024, n_seg=36, shade=0.98)
    w.photo_wreath_ring(0.002, r_scale=0.98, tall=TALL, dome=0.018, n_seg=36, shade=0.86)
    w.photo_wreath_ring(0.024, r_scale=0.95, tall=TALL, dome=-0.016, n_seg=32, shade=0.74)

    # 28 volumetric 3D cupped photo marigolds, creamy-white jasmine clusters & serrated leaves around the frame rim
    for k in range(28):
        a = k * math.tau / 28.0 + rng.normal(0, 0.025)
        r = R + (0.026 if k % 2 == 0 else -0.007) + rng.normal(0, 0.008)
        y = -0.042 - (0.012 if k % 2 == 0 else 0.002) + rng.normal(0, 0.004)
        n = Vector((0.30 * math.cos(a), -1.0, 0.22 * math.sin(a) - 0.08)).normalized()
        w.shade = rng.uniform(0.84, 1.0)
        if k % 3 == 2:
            w.photo_jasmine(on(a, r, y - 0.005), n, radius=rng.uniform(0.036, 0.048), seed=k * 0.9)
        else:
            w.photo_marigold(on(a, r, y), n, radius=rng.uniform(0.040, 0.052), variant=k, with_leaf=(k % 2 == 0))

    # 8 corner-bridging photo blooms & leaves tucked directly against the 4 frame corners
    corner_specs = (
        (-0.212, -0.036, 0.258, 0),
        (0.212, -0.036, 0.258, 1),
        (-0.212, -0.036, -0.258, 2),
        (0.212, -0.036, -0.258, 3),
        (-0.228, -0.044, 0.232, 4),
        (0.228, -0.044, 0.232, 5),
        (-0.228, -0.044, -0.232, 6),
        (0.228, -0.044, -0.232, 7),
    )
    for cx, cy, cz, idx in corner_specs:
        sx = -1.0 if cx < 0 else 1.0
        sz = -1.0 if cz < 0 else 1.0
        n = Vector((sx * 0.26, -1.0, sz * 0.22)).normalized()
        w.shade = rng.uniform(0.86, 1.0)
        if idx % 3 == 1:
            w.photo_jasmine((cx, cy - 0.004, cz), n, radius=0.042, seed=idx * 1.3 + 2.0)
        else:
            w.photo_marigold((cx, cy, cz), n, radius=0.046, variant=idx + 3, with_leaf=True)
    w.shade = 1.0

    # Strands of fresh white jasmine trailing subtly from the lower rim
    for k in range(5):
        a = math.radians(224 + 23 * k + rng.normal(0, 3))
        o, length = on(a, 0.34, -0.042), rng.uniform(0.08, 0.15)
        pts = [o + Vector((0.006 * math.sin(t * 5 + k), -0.008, -length * t)) for t in np.linspace(0, 1, 7)]
        w.tube(pts, 0.0008, "straw", 3)
        for t in (0.3, 0.62, 0.94):
            i = min(5, int(t * 6))
            p = pts[i].lerp(pts[i + 1], t * 6 - i)
            w.photo_jasmine(p, (math.cos(a) * 0.25, -1, -0.4), radius=0.022, seed=k + t * 4)
    done(w, reach=0.07)


def bow():
    """The mourning bow of the wreath's stand, its knot at the origin: white cotton, two loops
    and two long tails, stained by the rain."""
    b = PhotoBunch("fu_wreath_bow_l", 12)
    rng = b.rng

    def band(points, width, cell="ribbon", v=(0, 1), flat=(0, -1, 0)):
        pts = sag(points, 14)
        verts, uvs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(Vector(flat))
            side = side.normalized() if side.length > 0.1 else Vector((1, 0, 0))
            for k in range(5):
                u = k / 4
                fold = 0.0035 * math.sin(u * math.tau * 1.3 + i * 0.35)
                verts.append(p + side * width * (u - 0.5) + Vector((0, fold, 0)))
                uvs.append((u, v[0] + (v[1] - v[0]) * i / (len(pts) - 1)))
        b.patch(verts, [(i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5) for i in range(len(pts) - 1) for k in range(4)], cell, uvs)
        return pts, width

    for s, low in ((-1, 0.0), (1, -0.016)):
        band([(0, -0.006, 0), (s * 0.05, -0.03, 0.026 + low), (s * 0.108, -0.034, 0.004 + low * 1.6), (s * 0.098, -0.012, -0.034 + low * 1.5),
              (s * 0.045, 0.0, -0.016 + low), (0, -0.002, -0.002)], 0.042, "ribbon", (0.02, 0.9))
    for s, length in ((-1, 0.235), (1, 0.295)):
        pts, width = band([(0, -0.004, -0.004), (s * 0.02, -0.02, -length * 0.3), (s * 0.052, -0.012, -length * 0.66), (s * 0.044 + 0.006, -0.02, -length)],
                          0.044, "ribbon_end", (0.02, 0.97))
        for k in range(15):
            p = pts[-1] + Vector((width * (k / 14 - 0.5), 0, 0.002))
            b.tube([p, p + Vector((rng.normal(0, 0.003), rng.normal(0, 0.003), -rng.uniform(0.008, 0.03)))], 0.0005, "straw", 3)
    b.turned((0, -0.012, 0.012), (0, 0, -1), [(0.004, 0), (0.016, 0.004), (0.014, 0.013), (0.0165, 0.021), (0.005, 0.026)], "ribbon", 10)
    done(b, reach=0.04, floor=0.42)


# ------------------------------------------------------------------ the monks' vases
def bouquet(name, seed, turn):
    """What stands in one of the monks' vases, its mouth at the origin. Nothing hangs over the
    front of the table (-Y), where their note lies."""
    f = PhotoBunch(name, seed)
    rng = f.rng

    def stem(head, bend=0.0, radius=0.0024, cell="stem"):
        head = Vector(head)
        foot = Vector((head.x * 0.06, head.y * 0.06, -0.06))
        lip = Vector((head.x * 0.14, head.y * 0.14, 0.01))
        mid = lip.lerp(head, 0.55) + Vector((head.x * 0.1, head.y * 0.1, 0.05 + bend))
        f.tube(sag([foot, lip, mid, head], 9), radius, cell, 5, end=radius * 0.75)
        return (head - mid).normalized()

    # Tall photo marigold & jasmine stems arranged in a generous Cambodian altar bouquet
    for k, (deg, r, z, hang) in enumerate(((95, 0.05, 0.27, 0), (188, 0.14, 0.12, 0.7), (352, 0.155, 0.11, 0.7), (58, 0.12, 0.21, 0.35))):
        a = math.radians(deg) + turn
        if hang and math.sin(a) < -0.35:
            a = -a
        head = Vector((math.cos(a) * r, math.sin(a) * r, z))
        n = Vector((math.cos(a) * 0.6, math.sin(a) * 0.6 - 0.3, 0.9 - 1.2 * hang)).normalized()
        stem(head - n * 0.005, 0.08 * hang, 0.003)
        f.shade = rng.uniform(0.86, 1.0)
        if k % 2 == 0:
            f.photo_marigold(head, n, radius=rng.uniform(0.052, 0.062), variant=k, with_leaf=True)
        else:
            f.photo_jasmine(head, n, radius=rng.uniform(0.048, 0.058), seed=k * 1.1)

    for j in range(18):
        a = j * 2.399963 + turn
        lift = rng.uniform(0.18, 1.38)
        r = 0.155 * math.sin(lift) + 0.02
        z = 0.08 + 0.185 * math.cos(lift)
        head = Vector((math.cos(a) * r, math.sin(a) * r * 0.82, z))
        n = Vector((math.cos(a) * math.sin(lift), math.sin(a) * math.sin(lift) - 0.35, 0.75 * math.cos(lift) + 0.15)).normalized()
        stem(head, 0.02, 0.0018)
        f.shade = rng.uniform(0.82, 1.0)
        if j % 3 == 0:
            f.photo_jasmine(head, n, radius=rng.uniform(0.036, 0.046), seed=j * 0.7)
        else:
            f.photo_marigold(head, n, radius=rng.uniform(0.038, 0.049), variant=j, with_leaf=(j % 2 == 0))
    f.shade = 1.0

    # Foliage framing the vase shoulders
    for j in range(11):
        a = math.tau * (j + rng.uniform(-0.3, 0.3)) / 11
        front = math.sin(a) < -0.45
        f.leaf((math.cos(a) * 0.02, math.sin(a) * 0.02, 0.004), (math.cos(a), math.sin(a), 0.75), rng.uniform(0.1, 0.13) if front else rng.uniform(0.13, 0.19),
               rng.uniform(0.034, 0.054), ("leaf_green", "leaf_spotted", "leaf_green", "leaf_dry")[j % 4], droop=2.1)
    for j in range(5):
        a = math.radians((20, 75, 120, 165, 215)[j]) + rng.normal(0, 0.1)
        f.frond((0, 0, 0.0), (math.cos(a) * 0.62, math.sin(a) * 0.62, 1), rng.uniform(0.24, 0.31), 0.075, "palm_green" if j % 2 else "palm_dry", 11,
                n=(-math.cos(a), -math.sin(a), 0.6), droop=1.0)
    done(f, reach=0.06)


# ------------------------------------------------------------------ along the coffin
def garland():
    """Photo marigold and jasmine strung along the coffin lid's front edge; width < 2.06 m."""
    g = PhotoBunch("coffin_garland_flowers", 5)
    rng = g.rng
    zl, yf = 0.919, -0.376
    pins = (-0.92, -0.31, 0.31, 0.92)

    def threaded(line, gap, radius, ragged=0.04):
        length = sum((b - a).length for a, b in zip(line, line[1:]))
        g.tube(line, 0.001, "straw", 3)
        n = int(length / gap)
        for i in range(n + 1):
            t = i / max(1, n) * (len(line) - 1)
            k = min(len(line) - 2, int(t))
            p = line[k].lerp(line[k + 1], t - k)
            d = (line[k + 1] - line[k]).normalized()
            if rng.random() < ragged:
                continue
            out = Vector((rng.normal(0, 0.22), -1, rng.normal(-0.18, 0.24))).normalized()
            g.shade = rng.uniform(0.84, 1.0)
            g.photo_marigold(p + Vector((0, -0.004, 0)), out, radius=radius * rng.uniform(0.88, 1.12), variant=i, with_leaf=(i % 4 == 0))
            if i % 2 == 0:
                g.photo_jasmine(p + d * gap * 0.5 + Vector((0, -0.01, -0.006)), out, radius=radius * 0.78, seed=i * 0.8)
        g.shade = 1.0

    for k, (a, b) in enumerate(zip(pins, pins[1:])):
        deep = (0.1, 0.118, 0.094)[k]
        line = [Vector((a + (b - a) * t, yf + 0.016 * 4 * t * (1 - t), zl + 0.028 - deep * 4 * t * (1 - t))) for t in np.linspace(0, 1, 15)]
        threaded(line, 0.046, 0.032)
    for k, (x, n) in enumerate(zip(pins, (0.11, 0.14, 0.1, 0.26))):
        line = [Vector((x + 0.004 * math.sin(t * 6 + k), yf - 0.004 + 0.025 * t * (n > 0.2), zl + 0.02 - n * t)) for t in np.linspace(0, 1, 8)]
        threaded(line, 0.044, 0.028, 0.06)
        end = line[-1]
        g.photo_jasmine(end + Vector((0, -0.006, -0.014)), (0, -1, -0.35), radius=0.03, seed=k * 1.4)
    done(g, reach=0.035)


# ------------------------------------------------------------------ folded leaf
def leaf_cup(name, seed):
    """A lotus folded from banana leaf to hold a candle (one stands at the origin)."""
    c = PhotoBunch(name, seed)
    rng = c.rng
    point = (0.62, 0.95, 1.0, 0.72, 0.06)
    for ring, (count, r, tilt, length, width) in enumerate(((8, 0.036, 0.98, 0.1, 0.05), (7, 0.029, 1.2, 0.104, 0.044))):
        for j in range(count):
            a = math.tau * (j + 0.5 * ring) / count + rng.normal(0, 0.05)
            out = Vector((math.cos(a), math.sin(a), 0))
            gone = ring == 0 and rng.random() < 0.25
            t = tilt - (0.36 if gone else 0) + rng.normal(0, 0.06)
            d = out * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)
            up = Vector((0, 0, 1)) * math.cos(t) - out * math.sin(t)
            c.shade = rng.uniform(0.76, 1.0)
            for layer in range(2):
                c.strip(out * (r + 0.0016 * layer) + Vector((0, 0, 0.006 + 0.001 * layer)), d, up, length * (1 - 0.18 * layer) * rng.uniform(0.94, 1.05),
                        width * (1 + 0.1 * layer), "banana_dry" if gone or rng.random() < 0.12 else "banana_leaf", 4, 2, curl=0.5 - 1.3 * gone, cup=0.85,
                        droop=0.25 * gone, twist=rng.normal(0, 0.12), profile=lambda s: point[int(round(s * 4))],
                        u0=rng.uniform(0, 0.3), u1=rng.uniform(0.7, 1.0))
    c.shade = 0.72
    c.turned((0, 0, 0.0), (0, 0, 1), [(0.0, 0.0105), (0.038, 0.0105), (0.051, 0.006), (0.049, 0.0)], "banana_dry", 12)
    for j in range(4):
        a = rng.uniform(0, math.tau)
        o = Vector((math.cos(a) * 0.043, math.sin(a) * 0.043, 0.022))
        c.tube([o, o + Vector((-math.sin(a), math.cos(a), 0.12)) * 0.02], 0.0009, "palm_dry", 4)
    c.shade = 1.0
    done(c, reach=0.05, floor=0.34)


def slathor():
    """The pair of banana-stem offerings that stand either side of the wreath."""
    s = PhotoBunch("fu_slathor", 33)
    rng = s.rng
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        s.tube([(math.cos(a) * 0.075, math.sin(a) * 0.075, 0.0), (math.cos(a) * 0.036, math.sin(a) * 0.036, 0.12)], 0.0052, "palm_dry", 6, cap=True)
    s.shade = 0.85
    s.turned((0, 0, 0.07), (0, 0, 1), [(0.0, 0.0), (0.05, 0.0), (0.052, 0.01), (0.05, 0.1), (0.046, 0.21), (0.043, 0.222), (0.0, 0.219)], "banana_leaf", 16, 1)
    s.shade = 1.0
    for row, (z, count, length) in enumerate(((0.078, 14, 0.1), (0.116, 13, 0.096), (0.156, 13, 0.09), (0.197, 12, 0.084), (0.238, 11, 0.074))):
        for j in range(count):
            a = math.tau * (j + 0.5 * (row % 2)) / count + rng.normal(0, 0.04)
            out = Vector((math.cos(a), math.sin(a), 0))
            limp = rng.random() < 0.12
            t = 1.12 + 0.03 * row - 1.0 * limp + rng.normal(0, 0.05)
            d = out * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)
            up = Vector((0, 0, 1)) * math.cos(t) - out * math.sin(t)
            s.shade = rng.uniform(0.76, 1.0)
            cell = "banana_dry" if limp or rng.random() < 0.14 else "banana_leaf"
            for layer, wide in ((0, 0.03), (1, 0.034), (2, 0.03)):
                s.strip(out * (0.047 + 0.0014 * layer) + Vector((0, 0, z - 0.004 * layer)), d, up, length * (1 - 0.24 * layer), wide, cell, 5, 2,
                        curl=-0.75 + 0.3 * layer - 0.5 * limp, cup=0.8, droop=1.2 * limp, twist=rng.normal(0, 0.12),
                        profile=lambda q: (1.0, 0.94, 0.78, 0.54, 0.28, 0.04)[int(round(q * 5))], u0=0.15 * layer, u1=0.15 * layer + 0.6)
    s.shade = 1.0
    for j in range(8):
        a = math.tau * j / 8 + rng.normal(0, 0.1)
        z = (0.13, 0.172, 0.222)[j % 3]
        s.leaf((math.cos(a) * 0.062, math.sin(a) * 0.062, z), (math.cos(a), math.sin(a), 0.5), 0.062, 0.044, ("leaf_green", "leaf_spotted", "leaf_green")[j % 3],
               droop=1.6, rows=5)
    for j in range(8):
        a = math.tau * j / 8 + 0.3
        o = Vector((math.cos(a) * 0.072, math.sin(a) * 0.072, (0.17, 0.222)[j % 2]))
        if j % 2 == 0:
            s.photo_marigold(o, (math.cos(a), math.sin(a), 0.25), radius=0.03, variant=j)
        else:
            s.photo_jasmine(o, (math.cos(a), math.sin(a), 0.25), radius=0.026, seed=j)
    for j in range(8):
        a = math.tau * j / 8
        s.photo_jasmine((math.cos(a) * 0.042, math.sin(a) * 0.042, 0.287), (math.cos(a), math.sin(a), 0.65), radius=0.022, seed=j * 0.6)
    done(s, reach=0.05, floor=0.32)


# ------------------------------------------------------------------ fallen
def fallen():
    old = ("white_bruised", "white_brown", "white_dead", "yellow_bruised", "yellow_brown", "yellow_dead", "plumeria_brown", "lotus_brown", "lotus_bruised", "yellow_bruised")
    under = PhotoBunch("fu_petals_wreath", 61)
    under.fallen((0, 0), 0.46, 80, old)
    for x, y, v in ((-0.23, -0.1, 0), (0.31, 0.06, 1)):
        under.photo_marigold((x, y, 0.022), (0.2, -0.5, 0.55), radius=0.038, variant=v)
    done(under, reach=0.04, floor=0.4)
    table = PhotoBunch("fu_petals_monks", 63)
    for x in (-0.25, 0.25):
        table.fallen((x, 0.07), 0.15, 15, old)
    table.v = [(x, max(y, 0.0), z) for x, y, z in table.v]
    done(table, reach=0.03, floor=0.4)
    afloat = PhotoBunch("fu_petals_bowl", 64)
    afloat.fallen((0.012, 0.008), 0.05, 9, ("white_bruised", "white_brown", "plumeria_brown", "yellow_brown"))
    afloat.photo_jasmine((-0.024, -0.016, 0.008), (0.1, 0.1, 1), radius=0.024, seed=1.2)
    done(afloat, reach=0.03, floor=0.5)


wreath()
bow()
bouquet("fu_monks_flowers_0.25", 41, 0.3)
bouquet("fu_monks_flowers_-0.25", 42, 2.0)
garland()
leaf_cup("fu_leaf_cup_0", 71)
leaf_cup("fu_leaf_cup_1", 72)
leaf_cup("fu_leaf_cup_2", 73)
slathor()
fallen()


def look(folder, views):
    scene.render.resolution_x, scene.render.resolution_y = 900, 620
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.15
    scene.view_settings.view_transform = "Standard"
    nodes, links = material.node_tree.nodes, material.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    paint = bsdf.inputs["Base Color"].links[0].from_socket
    times, shade = nodes.new("ShaderNodeMixRGB"), nodes.new("ShaderNodeAttribute")
    times.blend_type, shade.attribute_name = "MULTIPLY", "shade"
    times.inputs[0].default_value = 1
    links.new(paint, times.inputs[1])
    links.new(shade.outputs[0], times.inputs[2])
    links.new(times.outputs[0], bsdf.inputs["Base Color"])
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
    lamp.data.color, lamp.data.shadow_soft_size = (1, 0.84, 0.62), 0.04
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    for o in (lamp, cam):
        scene.collection.objects.link(o)
    scene.camera = cam
    for name, names, eye, at, power in views:
        for o in built:
            o.hide_render = o.name not in names
        cam.location, lamp.location = eye, Vector(eye) + Vector((-0.35 * power, 0, 0.25 * power))
        cam.data.clip_start, cam.data.lens = 0.01, 40
        lamp.data.energy = 85 * (Vector(eye) - Vector(at)).length ** 2
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"fl_{name}.png")
        bpy.ops.render.render(write_still=True)


if "--look" in ARGS:
    look(ARGS[ARGS.index("--look") + 1], [
        ("wreath", ["fu_wreath_flowers", "fu_wreath_bow_l"], (0.15, -1.9, 0.05), (0, 0, -0.03), 1),
        ("vase", ["fu_monks_flowers_0.25"], (0.05, -0.72, 0.22), (0, 0, 0.12), 0.6),
        ("garland", ["coffin_garland_flowers"], (0.45, -0.85, 1.1), (0.5, -0.36, 0.86), 0.5),
    ])
for o in bpy.data.objects:
    o.select_set(o in built)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="AUTO",
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False)
print("wrote", OUT, os.path.getsize(OUT))
