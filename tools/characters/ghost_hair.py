"""Hair for a sculpted head whose locks are one smooth clay surface (build-white-ghost.py).

`dress(body, rig, mask, images)`:
1. reads which way each carved lock runs (the direction its normals change least), turned to
   run from the crown down;
2. combs single strands along it into the baked colour, roughness and normal maps;
3. lays ribbons of loose strands (alpha-tested cards) over the locks, rooted in them and
   following them, their tips hanging free: the outline breaks into hair instead of clay.
The face is left clear: no ribbon starts on it and the fringe's tips stop short of it.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

STEP = .0125                # metres between a ribbon's rings
COLUMNS = 8                 # lock styles across the strand sheet, the last two sparse
SHEET = 1024
# Wet black hair, sRGB: the sculpt's flat black lifted just enough for strands to read by a lamp.
TONE = (.074, .069, .07)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def arrays(body):
    me = body.data
    n = len(me.vertices)
    co, no = np.empty(n * 3), np.empty(n * 3)
    me.vertices.foreach_get('co', co)
    me.vertices.foreach_get('normal', no)
    edges = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', edges)
    return co.reshape(-1, 3), no.reshape(-1, 3), edges.reshape(-1, 2)


def flow(co, no, edges, mask):
    """Unit tangents along the locks, from the crown down (zero off the hair)."""
    ids = np.nonzero(mask)[0]
    tree = KDTree(len(ids))
    for k, i in enumerate(ids):
        tree.insert(co[i], k)
    tree.balance()
    top = co[ids][co[ids][:, 2] > co[ids][:, 2].max() - .02].mean(0)
    out = np.zeros_like(co)
    for i in ids:
        n = no[i]
        near = ids[[k for _, k, _ in tree.find_n(co[i], 30)]]
        near = near[no[near] @ n > .2]
        radial = co[i] - top
        radial[2] = 0
        want = np.array((0, 0, -1.0)) + unit(radial) * max(0, n[2]) * 1.2
        want -= n * (want @ n)
        want = unit(want)
        side = np.cross(n, want)
        d = no[near] - n
        a, b = d @ want, d @ side
        # Least change of normal: along the lock. 2x2 principal axes in (want, side).
        xx, yy, xy = (a * a).sum(), (b * b).sum(), (a * b).sum()
        angle = .5 * math.atan2(2 * xy, xx - yy) + math.pi / 2
        if math.cos(angle) < 0:
            angle += math.pi
        strength = math.hypot(xx - yy, 2 * xy) / max(xx + yy, 1e-9)
        angle = math.atan2(math.sin(angle), math.cos(angle))
        along = want * math.cos(angle) + side * math.sin(angle)
        out[i] = want * .45 + along * strength * max(0, math.cos(angle)) ** .5
    for _ in range(7):
        total = out.copy()
        np.add.at(total, edges[:, 0], out[edges[:, 1]] * .6)
        np.add.at(total, edges[:, 1], out[edges[:, 0]] * .6)
        total -= no * (total * no).sum(1, keepdims=True)
        out = unit(total)
        out[~mask] = 0
    return out


# --- strands combed into the baked maps ---------------------------------------------------------

def value_noise(p, cell, seed):
    """Smooth solid noise, 0..1, at points `p` (n, 3)."""
    q = p / cell
    base = np.floor(q).astype(np.int64)
    f = (q - base).astype(np.float32)
    f = f * f * (3 - 2 * f)
    total = np.zeros(len(p), np.float32)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((base[:, 0] + dx) * 73856093 ^ (base[:, 1] + dy) * 19349663 ^ (base[:, 2] + dz) * 83492791 ^ seed)
                h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
                v = ((h ^ (h >> 16)) & 0xFFFF).astype(np.float32) / 65535
                total += (v * (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1])
                          * (f[:, 2] if dz else 1 - f[:, 2]))
    return total


def combed(p, d, cell, reach, steps, seed):
    """Solid noise smeared along `d`: streaks `cell` wide and `reach` long, stretched to 0..1.
    The steps must be shorter than a cell, or the streaks break up into scales."""
    total = np.zeros(len(p), np.float32)
    for t in np.linspace(-reach / 2, reach / 2, steps):
        total += value_noise(p + d * t, cell, seed)
    total /= steps
    lo, hi = np.percentile(total, (4, 96))
    return np.clip((total - lo) / (hi - lo), 0, 1)


def texel_map(body, size, name, build):
    """A per-vertex quantity baked to float texels of the body's own unwrap."""
    scene = bpy.context.scene
    img = bpy.data.images.new(f'hair_{name}', size, size, float_buffer=True, alpha=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (0, 0, 0, 0)
    mat = bpy.data.materials.new(f'hair_{name}')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    emit, out, tex = (nodes.new(k) for k in ('ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage'))
    tex.image = img
    nodes.active = tex
    links.new(build(nodes), emit.inputs[0])
    links.new(emit.outputs[0], out.inputs[0])
    kept = body.data.materials[0]
    body.data.materials[0] = mat
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 0
    scene.cycles.samples = 1
    bpy.ops.object.bake(type='EMIT')
    body.data.materials[0] = kept
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)
    return px.reshape(size, size, 4)[..., :3]


def grain(place, colour, share, hair):
    """What the sculpt is too smooth for at arm's length: pores, fine dry creases and thin veins
    in the white of her face and feet, the thread of the cotton dress. Heights for both, and how
    much each darkens the colour (1 = as it was)."""
    size = len(place)
    z, y, x = place[..., 2], place[..., 1], place[..., 0]
    filled = (abs(place).sum(-1) > 1e-6) & (hair < .05)
    face = filled & (z > 1.315) & (y < .03) & (abs(x) < .085)
    feet = filled & (z < .058)
    cloth = filled & (z < 1.31) & ~feet & (share < .5)
    skin_h, cloth_h = np.zeros((size, size), np.float32), np.zeros((size, size), np.float32)
    worn = np.ones((size, size), np.float32)

    ys, xs = np.nonzero(face | feet)
    p = place[ys, xs].astype(np.float64)
    warp = np.stack([value_noise(p, .011, s) for s in (3, 5, 7)], 1) - .5
    pores = value_noise(p, .00075, 41) * .6 + value_noise(p, .0016, 43) * .4
    crease = 1 - abs(value_noise(p + warp * .009, .0021, 47) * 2 - 1)
    crease = np.clip((crease - .8) / .2, 0, 1) * np.clip(value_noise(p, .013, 49) * 2.2 - .7, 0, 1)
    vein = 1 - abs(value_noise(p + warp * .02, .017, 53) * 2 - 1)
    vein = np.clip((vein - .95) / .05, 0, 1) * value_noise(p, .03, 59)
    skin_h[ys, xs] = pores * .3 - crease * .11 + vein * .08
    worn[ys, xs] = 1 - .1 * crease - .2 * vein - .1 * (1 - pores)

    ys, xs = np.nonzero(cloth)
    p = place[ys, xs].astype(np.float64)
    down = np.tile((0, 0, 1.0), (len(p), 1))
    round_ = unit(np.stack((-p[:, 1], p[:, 0], np.zeros(len(p))), 1))
    weave = np.maximum(combed(p, down, .00095, .009, 12, 61), combed(p, round_, .00095, .009, 12, 67))
    slub = combed(p, down, .0026, .05, 20, 71)
    cloth_h[ys, xs] = weave * .3 + slub * .16
    worn[ys, xs] = .9 + .12 * weave - .05 * (1 - slub)
    return skin_h, cloth_h, worn


def comb(body, mask, tangents, images):
    size = images['colour'].size[0]
    me = body.data
    for name, values in (('hair_flow', tangents * .5 + .5), ('hair_share', np.repeat(mask[:, None] * 1.0, 3, 1))):
        if name in me.attributes:
            me.attributes.remove(me.attributes[name])
        me.attributes.new(name, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', values.ravel())

    def attribute(name):
        def build(nodes):
            node = nodes.new('ShaderNodeAttribute')
            node.attribute_name = name
            return node.outputs['Vector']
        return build

    share = texel_map(body, size, 'share', attribute('hair_share'))[..., 0]
    place = texel_map(body, size, 'place', lambda nodes: nodes.new('ShaderNodeNewGeometry').outputs['Position'])
    along = texel_map(body, size, 'along', attribute('hair_flow')) * 2 - 1
    for name in ('hair_flow', 'hair_share'):
        me.attributes.remove(me.attributes[name])

    colour = np.empty(size * size * 4, np.float32)
    images['colour'].pixels.foreach_get(colour)
    colour = colour.reshape(size, size, 4)
    # Hair by its vertices and by its own colour: the line round the face stays sharp.
    luma = colour[..., :3] @ np.array((.2126, .7152, .0722), np.float32)
    here = np.clip((share - .35) / .3, 0, 1) * np.clip((.16 - luma) / .06, 0, 1)
    ys, xs = np.nonzero(here > .01)
    p, d = place[ys, xs].astype(np.float64), unit(along[ys, xs]).astype(np.float64)
    fine = combed(p, d, .0009, .022, 33, 11)
    mid = combed(p, d, .0023, .04, 25, 23)
    lock = combed(p, d, .0065, .07, 15, 37)
    rise = .5 * fine + .33 * mid + .17 * lock

    skin_h, cloth_h, worn = grain(place, colour, share, here)
    colour[..., :3] *= worn[..., None]
    strength = here[ys, xs]
    tone = np.array(TONE, np.float32)
    # Dark roots between the strands, a few paler ones catching the lamp.
    level = .3 + 1.15 * rise ** 1.5 + .55 * np.clip(fine - .82, 0, 1) / .18 * mid
    strand = tone[None] * level[:, None] * (1 + (lock[:, None] - .5) * np.array((.22, .04, -.16)))
    old = colour[ys, xs, :3]
    colour[ys, xs, :3] = old + (strand - old) * strength[:, None]
    images['colour'].pixels.foreach_set(colour.ravel())

    height = np.zeros((size, size), np.float32)
    height[ys, xs] = rise
    inside = np.zeros((size, size), bool)
    inside[ys, xs] = True
    rest = (abs(place).sum(-1) > 1e-6) & ~inside

    def slope(axis, height=height, inside=inside):
        ahead, back = np.roll(height, -1, axis), np.roll(height, 1, axis)
        both = np.roll(inside, -1, axis) & np.roll(inside, 1, axis) & inside
        return np.where(both, (ahead - back) * .5, 0)

    k = 2.1 * size / 4096
    normal = np.empty(size * size * 4, np.float32)
    images['normal'].pixels.foreach_get(normal)
    normal = normal.reshape(size, size, 4)
    n = normal[..., :3] * 2 - 1
    n[..., 0] -= slope(1) * k * here * max(n.shape[0] / 2048, 1)
    n[..., 1] -= slope(0) * k * here * max(n.shape[0] / 2048, 1)
    for axis, channel in ((1, 0), (0, 1)):
        n[..., channel] -= slope(axis, skin_h + cloth_h, rest) * k * max(size / 2048, 1)
    normal[..., :3] = unit(n) * .5 + .5
    images['normal'].pixels.foreach_set(normal.ravel())

    orm = np.empty(size * size * 4, np.float32)
    images['orm'].pixels.foreach_get(orm)
    orm = orm.reshape(size, size, 4)
    orm[ys, xs, 0] *= 1 - strength * (1 - rise) * .45
    orm[ys, xs, 1] += ((.62 - .2 * rise) - orm[ys, xs, 1]) * strength
    images['orm'].pixels.foreach_set(orm.ravel())
    for img in images.values():
        img.pack()
    print('HAIR_COMBED', len(ys), 'texels', 'tone', [round(float(c), 4) for c in tone], flush=True)
    return tone


# --- the strand sheet ----------------------------------------------------------------------------

def strand_sheet(tone):
    """Locks of single strands, roots at the top. Colour with alpha, normal, roughness."""
    rng = np.random.default_rng(1932)
    h, w = SHEET, SHEET // COLUMNS
    rgb = np.zeros((h, SHEET, 3), np.float32)
    alpha = np.zeros((h, SHEET), np.float32)
    across = np.zeros((h, SHEET), np.float32)
    x = np.arange(w)[None] + .5
    v = (np.arange(h)[:, None] + .5) / h                 # 0 root, 1 tip
    for c in range(COLUMNS):
        count = (74, 66, 58, 50, 40, 30, 13, 7)[c]
        clumps = np.sort(rng.uniform(.14, .86, max(2, count // 11)))
        cols = slice(c * w, (c + 1) * w)
        for depth in np.linspace(0, 1, count):
            at = rng.uniform(.06, .94)
            goal = clumps[np.argmin(abs(clumps - at + rng.normal(0, .12)))]
            pull = rng.uniform(.45, .95)
            bend = pull * np.clip(v, 0, 1) ** rng.uniform(1.1, 2.2)
            line = at + (goal + rng.normal(0, .035) - at) * bend
            line = line + .012 * np.sin(v * rng.uniform(5, 15) + rng.uniform(0, 6.3)) * (.3 + v)
            end = rng.uniform(.62, 1.0) if c < 6 else rng.uniform(.75, 1.0)
            start = rng.uniform(0, .05)
            thick = rng.uniform(.75, 1.25) * np.clip((end - v) / .22, .35, 1)
            off = (x - np.clip(line, .03, .97) * w) / thick
            cover = np.clip(1.35 - abs(off) * .95, 0, 1) * np.clip((end - v) / .015, 0, 1) * np.clip((v - start) / .02, 0, 1)
            shade = (.42 + .75 * depth) * rng.uniform(.65, 1.4) * (1.9 if rng.random() < .05 else 1)
            warm = 1 + rng.normal(0, .07) * np.array((1, 0, -1))
            lit = shade * (1 - .3 * np.clip(abs(off), 0, 1))
            m = cover[..., None]
            rgb[:, cols] = rgb[:, cols] * (1 - m) + lit[..., None] * tone * warm * 1.35 * m
            across[:, cols] = across[:, cols] * (1 - cover) + np.clip(off, -1, 1) * cover
            alpha[:, cols] = np.maximum(alpha[:, cols], cover)
    # Colour under the transparent texels, so the small mips do not turn grey at the edges.
    known = alpha > .2
    fill = rgb.copy()
    for _ in range(10):
        count = sum(np.roll(known, s, a).astype(np.float32) for s in (1, -1) for a in (0, 1))
        total = sum(np.roll(fill * known[..., None], s, a) for s in (1, -1) for a in (0, 1))
        new = ~known & (count > 0)
        fill[new] = total[new] / count[new][:, None]
        known |= new
    fill[~known] = tone

    def image(name, data, colour=False):
        img = bpy.data.images.new(name, SHEET, h, alpha=True)
        if not colour:
            img.colorspace_settings.name = 'Non-Color'
        else:
            img.alpha_mode = 'CHANNEL_PACKED'
        # Blender's rows run upwards: v = 1 is the root.
        img.pixels.foreach_set(data[::-1].astype(np.float32).ravel())
        img.pack()
        return img

    one = np.ones((h, SHEET, 1), np.float32)
    n = unit(np.dstack((across * .75, np.zeros_like(across), np.ones_like(across)))) * .5 + .5
    orm = np.dstack((np.clip(.55 + .45 * alpha, 0, 1), np.full_like(alpha, .5), np.zeros_like(alpha)))
    # `tone` was read from pixels, which are stored as sRGB values for an 8-bit image.
    return (image('T_white_ghost_hair_BC', np.concatenate((np.clip(fill, 0, 1), alpha[..., None]), 2), True),
            image('T_white_ghost_hair_N', np.concatenate((n, one), 2)),
            image('T_white_ghost_hair_ORM', np.concatenate((orm, one), 2)))


def strand_material(tone):
    colour, normal, orm = strand_sheet(tone)
    mat = bpy.data.materials.new('M_white_ghost_hair')
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')

    def sheet(img):
        node = nodes.new('ShaderNodeTexImage')
        node.image = img
        return node

    bc = sheet(colour)
    links.new(bc.outputs[0], bsdf.inputs['Base Color'])
    cut = nodes.new('ShaderNodeMath')
    cut.operation = 'GREATER_THAN'
    cut.inputs[1].default_value = .4
    links.new(bc.outputs[1], cut.inputs[0])
    links.new(cut.outputs[0], bsdf.inputs['Alpha'])
    bump = nodes.new('ShaderNodeNormalMap')
    links.new(sheet(normal).outputs[0], bump.inputs['Color'])
    links.new(bump.outputs[0], bsdf.inputs['Normal'])
    sep = nodes.new('ShaderNodeSeparateColor')
    links.new(sheet(orm).outputs[0], sep.inputs[0])
    links.new(sep.outputs[1], bsdf.inputs['Roughness'])
    links.new(sep.outputs[2], bsdf.inputs['Metallic'])
    return mat


# --- the ribbons -----------------------------------------------------------------------------------

def on_face(p):
    """Her face, and the air just in front of it."""
    return abs(p[0] - .005) < .062 and p[1] < -.045 and 1.315 < p[2] < 1.535


def in_mouth(co):
    """The dark inside of her scream, and her throat between the locks: the hair's colour, not hair."""
    x, y, z = co[..., 0], co[..., 1], co[..., 2]
    mouth = (abs(x) < .037) & (y < -.05) & (z > 1.335) & (z < 1.475)
    throat = (abs(x) < .05) & (y < .01) & (y > -.078) & (z < 1.37)
    return mouth | throat


def ribbons(body, rig, mask, tangents, tone, spacing=.0092):
    rng = np.random.default_rng(79)
    co, no, _ = arrays(body)
    me = body.data
    me.calc_loop_triangles()
    tris = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get('vertices', tris)
    tris = tris.reshape(-1, 3)
    points = [Vector(c) for c in co]
    all_of = BVHTree.FromPolygons(points, tris.tolist())
    hair_tris = tris[mask[tris].all(1)]
    hair = BVHTree.FromPolygons(points, hair_tris.tolist())

    def at(p):
        hit, n, face, dist = hair.find_nearest(Vector(p))
        ids = hair_tris[face]
        k = 1 / (np.linalg.norm(co[ids] - np.array(hit), axis=1) + 1e-5)
        k /= k.sum()
        return np.array(hit), unit(k @ no[ids]), unit(k @ tangents[ids]), dist, ids[k.argmax()]

    ids = np.nonzero(mask)[0]
    rng.shuffle(ids)
    taken = KDTree(len(ids))
    chosen = []
    grid = {}
    for i in ids:
        # Only the hair that shows: nothing of her close in front of it.
        p = Vector(co[i] + no[i] * .004)
        if all_of.ray_cast(p, Vector(no[i]), .05)[0] is not None or on_face(co[i]):
            continue
        key = tuple((co[i] // spacing).astype(int))
        near = [q for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
                for q in grid.get((key[0] + dx, key[1] + dy, key[2] + dz), ())]
        if any(((co[i] - co[q]) ** 2).sum() < spacing ** 2 for q in near):
            continue
        grid.setdefault(key, []).append(i)
        chosen.append(i)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    normals, follow = [], []
    cards = 0
    for i in chosen:
        wild = rng.random() < .13
        length = rng.uniform(.12, .3) * (1.1 if wild else 1)
        lift = rng.uniform(.006, .014) if wild else rng.uniform(.0012, .0042)
        free = rng.uniform(.015, .055)
        p, n, d, _, vert = at(co[i])
        rings = [(p - n * .0015, n, d, vert)]
        side_drift = rng.normal(0, .1)
        gone = 0.0
        travelled = 0.0
        while travelled < length:
            turn = d + np.cross(n, d) * side_drift
            q = p + unit(turn) * STEP
            hit, n2, d2, dist, v2 = at(q)
            beyond = (hit - q) @ d < -.006 or dist > .013
            if beyond or gone:
                # Past the lock's end: it hangs.
                gone += STEP
                if gone > free or on_face(q):
                    break
                d = unit(d * .75 + np.array((0, 0, -1.0)) * .35 + n * .05)
                q = p + d * STEP
                near, m, _, far = all_of.find_nearest(Vector(q))
                if (Vector(q) - near).dot(m) < .003:
                    q = np.array(near + m * .003)
                p = q
                rings.append((p, n, d, vert))
            else:
                travelled += STEP
                # A short step across a gap is smoothed, a lock's own shape followed.
                grown = min(1, travelled / .05)
                p = q * .35 + hit * .65
                n, d, vert = unit(n * .5 + n2 * .5), unit(d * .35 + d2 * .65), v2
                if on_face(p):
                    break
                rings.append((p + n * lift * grown, n, d, vert))
        if len(rings) < 4:
            continue
        # A lock bends; it has no corners.
        line = np.array([r[0] for r in rings])
        for _ in range(3):
            line[1:-1] = line[1:-1] * .4 + (line[:-2] + line[2:]) * .3
        ahead = unit(np.gradient(line, axis=0))
        rings = [(line[k], n, unit(ahead[k] - n * (ahead[k] @ n) * .5), v) for k, (_, n, _, v) in enumerate(rings)]
        column = int(rng.integers(6, 8)) if wild else int(rng.integers(0, 6))
        wide = rng.uniform(.012, .02) if wild else rng.uniform(.011, .019)
        flip = rng.random() < .5
        roll = rng.normal(0, .22)
        last = len(rings) - 1
        row = []
        for k, (p, n, d, vert) in enumerate(rings):
            u = k / last
            side = unit(np.cross(n, d))
            side = unit(side * math.cos(roll) + n * math.sin(roll))
            half = wide * .5 * (.62 + .5 * math.sin(math.pi * min(1, u * 1.15 + .1)))
            pair = []
            for s in (-1, 1):
                q = p + side * half * s
                pair.append(bm.verts.new(q))
                normals.append(unit(n + side * s * .55))
                follow.append(vert)
            row.append((pair, u))
        l, r = column / COLUMNS, (column + 1) / COLUMNS
        if flip:
            l, r = r, l
        for (a, ua), (b, ub) in zip(row, row[1:]):
            f = bm.faces.new((a[0], b[0], b[1], a[1]))
            for loop, value in zip(f.loops, ((l, 1 - ua), (l, 1 - ub), (r, 1 - ub), (r, 1 - ua))):
                loop[uv].uv = value
        cards += 1
    mesh = bpy.data.meshes.new('white_ghost_hair')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('white_ghost_hair', mesh)
    body.users_collection[0].objects.link(obj)
    mesh.materials.append(strand_material(tone))
    for f in mesh.polygons:
        f.use_smooth = True
    mesh.normals_split_custom_set_from_vertices(normals)

    # Each ribbon moves with the lock it grows from.
    names = {g.index: g.name for g in body.vertex_groups}
    groups = {}
    for k, vert in enumerate(follow):
        for g in me.vertices[vert].groups:
            name = names[g.group]
            if name not in groups:
                groups[name] = obj.vertex_groups.new(name=name)
            groups[name].add([k], g.weight, 'REPLACE')
    print('HAIR_RIBBONS', cards, 'tris', sum(len(f.vertices) - 2 for f in mesh.polygons), flush=True)
    return obj


def dress(body, rig, mask, images):
    co, no, edges = arrays(body)
    mask = mask & ~in_mouth(co)
    tangents = flow(co, no, edges, mask)
    tone = comb(body, mask, tangents, images)
    return ribbons(body, rig, mask, tangents, tone)
