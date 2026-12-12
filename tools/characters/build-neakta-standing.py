"""Episode 1's standing Neak Ta: the guardian of the land himself, seen twice (the ward shrine
by the south gate, and behind Sora at the last ritual; NeakTa.ts). The user's own model
(~/Downloads/NeakTa model.glb, made with Tripo on the studio's plan, December 2026), kept as
art-source/library/scans/neakta_standing.glb.

    blender -b --factory-startup --python-exit-code 1 -P tools/characters/build-neakta-standing.py
    npm run assets -- ep1/neakta_standing

`--quick` bakes small; `--rig` keeps the last bake and only makes the skeleton and clips again.

He keeps his own face, build and dress. What is changed, and why:
- 4.87 M triangles -> TRIS, on new UVs, with colour, normals and roughness baked from the sculpt.
- His sash was saffron over one bare shoulder: a monk's robe. He is not a monk, so it is dyed to
  the dull near-black of cloth left at a shrine for years; the waist cloth is a darker red.
- The generated tattoos are not real yantra and include broken Latin letters. They are faded
  until they read only as old, blurred ink.
- A skeleton (build-preay.py's MakeHuman bone names, which MocapFigure finds him by), standing
  still and walking on motion capture. Both cloths are fused to him: they follow his trunk and
  thighs, so he only walks far off in the dark (NeakTaWalker.ts).
"""
import importlib.util
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'tools/ep2'), str(ROOT / 'tools/areas')]
import aged_bake  # noqa: E402
import mocap as M  # noqa: E402

_spec = importlib.util.spec_from_file_location('build_preay', ROOT / 'tools/characters/build-preay.py')
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)

NAME = 'neakta_standing'
SRC = ROOT / f'art-source/library/scans/{NAME}.glb'
OUT = ROOT / f'art-export/ep1/{NAME}.glb'
BLEND = ROOT / f'art-source/characters/neakta-standing/{NAME}.blend'
BARE = BLEND.with_name(f'{NAME}_bare.blend')

# A head taller than Sora, under the house's 2.5 m floor. The sculpt is 1 unit tall.
HEIGHT = 2.0
TRIS = 80000
QUICK = '--quick' in sys.argv
SIZE = 2048 if QUICK else 4096
# Joints, as shares of his height, measured on the sculpt. He faces -Y, his left at +X.
H = HEIGHT
HIP = Vector((.052, -.016, .52)) * H
KNEE = Vector((.074, -.018, .285)) * H
ANKLE = Vector((.090, .006, .060)) * H
TOE = Vector((.118, -.100, .012)) * H
SHOULDER = Vector((.108, .008, .795)) * H
NECK = .815 * H
HEAD = .872 * H
SPINE_Y = -.006 * H
ss = P.smoothstep


def coords(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def import_source():
    there = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC))
    came = [o for o in bpy.context.scene.objects if o not in there]
    body = next(o for o in came if o.type == 'MESH')
    bpy.context.view_layer.update()
    world = body.matrix_world.copy()
    for o in [o for o in came if o is not body]:
        bpy.data.objects.remove(o)
    body.parent = None
    body.data.transform(world)
    body.matrix_world = Matrix()
    co = coords(body)
    body.data.transform(Matrix.Scale(HEIGHT / (co[:, 2].max() - co[:, 2].min()), 4))
    body.data.transform(Matrix.Translation((0, 0, -coords(body)[:, 2].min())))
    body.name = body.data.name = f'{NAME}_body'
    images = {}
    for node in body.data.materials[0].node_tree.nodes:
        if node.type == 'TEX_IMAGE':
            kind = 'BC' if 'basecolor' in node.image.name else 'N' if 'normal' in node.image.name else 'RM'
            images[kind] = node.image
    return body, images


def pixels(image):
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def blur(a, radius):
    """Three box passes along both axes (near enough a Gaussian)."""
    for _ in range(3):
        for axis in (0, 1):
            pad = [(0, 0)] * a.ndim
            pad[axis] = (radius + 1, radius)
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
            n = a.shape[axis]
            hi = np.take(c, np.arange(2 * radius + 1, 2 * radius + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            a = ((hi - lo) / (2 * radius + 1)).astype(np.float32)
    return a


def what_is_cloth(rgb):
    """Saffron sash and red waist cloth (0..1 each), by their hue, from the colour map."""
    hi, lo = rgb.max(-1), rgb.min(-1)
    span = np.maximum(hi - lo, 1e-5)
    sat = span / np.maximum(hi, 1e-5)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(hi == r, ((g - b) / span) % 6, np.where(hi == g, (b - r) / span + 2, (r - g) / span + 4)) * 60
    saffron = ss(18, 24, hue) * ss(62, 50, hue) * ss(.42, .55, sat) * ss(.16, .26, hi)
    red = np.maximum(ss(338, 346, hue), ss(10, 4, hue)) * ss(.42, .54, sat) * ss(.10, .18, hi)
    return saffron, red


def repaint(images):
    """The colour map with the cloths dyed, and the same with the ink faded out of the skin."""
    src = pixels(images['BC'])
    rgb = src[..., :3].copy()
    saffron, red = what_is_cloth(rgb)
    scale = rgb.shape[0] // 1024
    saffron, red = (np.clip(blur(m[..., None], scale)[..., 0] * 1.15, 0, 1) for m in (saffron, red))
    lum = rgb @ np.array([.2126, .7152, .0722], np.float32)
    # Sash: the weave and stains keep their light and dark; only the dye goes.
    soot = np.stack([lum * .42, lum * .365, lum * .31], -1) + .012
    rgb = rgb * (1 - saffron[..., None]) + soot * saffron[..., None]
    wine = rgb * np.array([.62, .58, .55], np.float32) + lum[..., None] * .05
    rgb = rgb * (1 - red[..., None]) + wine * red[..., None]
    # Ink: what is darker or lighter than the skin round it, at the size of a letter stroke.
    cloth = np.clip(saffron + red, 0, 1)
    skin = (1 - cloth)[..., None]
    wide = 9 * scale
    base = blur(rgb * skin, wide) / np.maximum(blur(skin, wide), 1e-3)
    faded = base + (rgb - base) * .22
    faded = rgb * (1 - skin) + faded * skin
    out = {}
    for name, value in (('dyed', rgb), ('faded', faded)):
        img = bpy.data.images.new(f'src_{name}', src.shape[1], src.shape[0], float_buffer=False)
        full = np.ones_like(src)
        full[..., :3] = np.clip(value, 0, 1)
        img.pixels.foreach_set(full.ravel())
        img.pack()
        out[name] = img
    masks = bpy.data.images.new('src_cloth', src.shape[1], src.shape[0], float_buffer=False)
    masks.colorspace_settings.name = 'Non-Color'
    full = np.ones_like(src)
    full[..., 0], full[..., 1], full[..., 2] = saffron, red, 0
    masks.pixels.foreach_set(full.ravel())
    masks.pack()
    out['cloth'] = masks
    return out, saffron, red


def sample(body, image):
    """An image read at every vertex through its UV (one of its corners)."""
    me = body.data
    h, w = image.shape
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    vi = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', vi)
    got = image[np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)]
    total = np.bincount(vi, got, len(me.vertices))
    return total / np.maximum(np.bincount(vi, minlength=len(me.vertices)), 1)


def keep(body, name, values):
    body.data.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', values.astype(np.float32))


def kept(body, name):
    values = np.empty(len(body.data.vertices), np.float32)
    body.data.attributes[name].data.foreach_get('value', values)
    return values


def sculpt_materials(high, images, paint):
    """The sculpt's own surface, the cloths dyed and the ink faded where he is tattooed."""
    mat = bpy.data.materials.new('neakta_sculpt')
    mat.use_nodes = True
    g = aged_bake.Nodes(mat)
    uv = g.new('ShaderNodeTexCoord').outputs['UV']

    def sheet(image):
        tex = g.new('ShaderNodeTexImage', interpolation='Cubic')
        tex.image = image
        g.link(uv, tex.inputs[0])
        return tex.outputs[0]

    at = g.new('ShaderNodeSeparateXYZ')
    g.link(g.coords, at.inputs[0])
    z = at.outputs[2]
    # Chest, back, belly and arms: above the waist cloth, below the jaw, short of the hands.
    region = g.math('MULTIPLY', g.ramp(z, .545 * H, .575 * H), g.ramp(z, .822 * H, .80 * H))
    out_x = g.math('ABSOLUTE', at.outputs[0])
    hands = g.math('MULTIPLY', g.ramp(out_x, .19 * H, .205 * H), g.ramp(z, .55 * H, .53 * H))
    region = g.math('MULTIPLY', region, g.math('SUBTRACT', 1.0, hands))
    colour = g.mix(region, sheet(paint['dyed']), sheet(paint['faded']))
    rm = g.new('ShaderNodeSeparateColor')
    g.link(sheet(images['RM']), rm.inputs[0])
    cloth = g.new('ShaderNodeSeparateColor')
    g.link(sheet(paint['cloth']), cloth.inputs[0])
    worn = g.math('ADD', cloth.outputs[0], cloth.outputs[1], clamp=True)
    # Cloth is dry; skin keeps a dull sheen for the lamp to find, never a wet plastic one.
    rough = g.math('MAXIMUM', g.math('MAXIMUM', rm.outputs[1], .5), g.math('MULTIPLY', worn, .9))
    fine = g.new('ShaderNodeNormalMap')
    g.link(sheet(images['N']), fine.inputs['Color'])
    emit = g.new('ShaderNodeEmission')
    bsdf = g.new('ShaderNodeBsdfPrincipled')
    g.link(colour, bsdf.inputs['Base Color'])
    g.link(rough, bsdf.inputs['Roughness'])
    g.link(fine.outputs[0], bsdf.inputs['Normal'])
    out = g.new('ShaderNodeOutputMaterial')
    g.link(bsdf.outputs[0], out.inputs[0])
    aged_bake.SURFACES.clear()
    aged_bake.SURFACES[mat] = dict(nodes=g, emit=emit, bsdf=bsdf, out=out, colour=colour, rough=rough, metal=0.0)
    high.data.materials.clear()
    high.data.materials.append(mat)


def lighten(high):
    """A copy of the sculpt welded over its UV seams and collapsed to TRIS."""
    body = high.copy()
    body.data = high.data.copy()
    bpy.context.scene.collection.objects.link(body)
    body.name = body.data.name = f'{NAME}_body'
    me = body.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    if me.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    dec = body.modifiers.new('decimate', 'DECIMATE')
    dec.ratio = TRIS / tris
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    for p in me.polygons:
        p.use_smooth = True
    print('NEAKTA_DECIMATED', tris, '->', len(me.polygons), flush=True)
    return body


def unwrap(body):
    """Fresh islands, the face given the room it needs."""
    me = body.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0015, area_weight=.4, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    aged_bake.part_overlaps(me)
    bm = bmesh.new()
    bm.from_mesh(me)
    layer = bm.loops.layers.uv.active
    seen = set()
    for start in bm.faces:
        if start.index in seen:
            continue
        island, stack = [], [start]
        seen.add(start.index)
        while stack:
            f = stack.pop()
            island.append(f)
            for loop in f.loops:
                other = loop.link_loop_radial_next
                if other.face.index in seen:
                    continue
                if ((loop[layer].uv - other.link_loop_next[layer].uv).length < 1e-5
                        and (loop.link_loop_next[layer].uv - other[layer].uv).length < 1e-5):
                    seen.add(other.face.index)
                    stack.append(other.face)
        c = sum((f.calc_center_median() for f in island), Vector()) / len(island)
        k = 2.3 if c.z > .83 * H and c.y < -.02 * H else 1.0
        for f in island:
            for loop in f.loops:
                loop[layer].uv *= k
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=.0015)
    bpy.ops.object.mode_set(mode='OBJECT')


def bare():
    """His light body and its baked maps: the slow half, kept in BARE."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.world = bpy.data.worlds.new('w')
    aged_bake.gpu(scene)
    high, images = import_source()
    high.name = 'sculpt'
    paint, saffron, red = repaint(images)
    body = lighten(high)
    keep(body, 'sash', sample(body, saffron))
    keep(body, 'waist', sample(body, red))
    unwrap(body)
    sculpt_materials(high, images, paint)
    aged_bake.maps(high, body, SIZE, QUICK, cage=.008, reach=.02, near=(.003, .008))
    bpy.data.objects.remove(high, do_unlink=True)
    body.data.materials[0].name = f'M_{NAME}'
    for _ in range(3):
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    BARE.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BARE))


def build_rig(body):
    co = coords(body)
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    rig = bpy.context.object
    rig.name = rig.data.name = f'{NAME}_rig'
    arm = rig.data
    for b in list(arm.edit_bones):
        arm.edit_bones.remove(b)

    def bone(name, head, tail, parent=None, connect=False):
        b = arm.edit_bones.new(name)
        b.head, b.tail = Vector(head), Vector(tail)
        b.roll = 0
        if parent:
            b.parent = arm.edit_bones[parent]
            b.use_connect = connect
        return name

    def centre(z, side, inner):
        """The middle of an arm at a height (clear of the body beyond `inner`)."""
        part = co[(abs(co[:, 2] - z) < .02 * H) & (co[:, 0] * side > inner * H)]
        return Vector(((part[:, 0].min() + part[:, 0].max()) / 2, (part[:, 1].min() + part[:, 1].max()) / 2, z))

    bone('root', (0, SPINE_Y, .53 * H), (0, SPINE_Y, .57 * H))
    heights = np.linspace(.57, .80, 6) * H
    parent = 'root'
    for i, n in enumerate(['spine05', 'spine04', 'spine03', 'spine02', 'spine01']):
        parent = bone(n, (0, SPINE_Y, heights[i]), (0, SPINE_Y, heights[i + 1]), parent, i > 0)
    neck = np.linspace(NECK, HEAD, 4)
    for i, n in enumerate(['neck01', 'neck02', 'neck03']):
        parent = bone(n, (0, SPINE_Y - .004 * i, neck[i]), (0, SPINE_Y - .004 * (i + 1), neck[i + 1]), parent, i > 0)
    bone('head', (0, SPINE_Y - .012, HEAD), (0, SPINE_Y - .012, H), 'neck03', True)
    marks = {}
    for side, s in ((1, 'L'), (-1, 'R')):
        m = Matrix.Diagonal((side, 1, 1))
        shoulder = m @ SHOULDER
        elbow, wrist, tip = centre(.630 * H, side, .135), centre(.505 * H, side, .175), centre(.415 * H, side, .175)
        marks[s] = [np.array(v) for v in (shoulder, elbow, wrist, tip)]
        bone(f'clavicle.{s}', (.012 * H * side, SPINE_Y - .02, .80 * H), shoulder, 'spine01')
        bone(f'upperarm01.{s}', shoulder, elbow, f'clavicle.{s}', True)
        bone(f'lowerarm01.{s}', elbow, wrist, f'upperarm01.{s}', True)
        bone(f'wrist.{s}', wrist, tip, f'lowerarm01.{s}', True)
        bone(f'upperleg01.{s}', m @ HIP, m @ KNEE, 'root')
        bone(f'lowerleg01.{s}', m @ KNEE, m @ ANKLE, f'upperleg01.{s}', True)
        bone(f'foot.{s}', m @ ANKLE, m @ TOE, f'lowerleg01.{s}', True)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('NEAKTA_ARMS', {s: [v.round(3).tolist() for v in m] for s, m in marks.items()}, flush=True)
    return rig, marks


def reshape_weights(body):
    """Cloth goes with the body it is wrapped round, never with an arm that brushes it."""
    co = coords(body)
    w, names = P.weights(body)
    col = {n: i for i, n in enumerate(names)}
    x, z = co[:, 0], co[:, 2]
    sash, waist = kept(body, 'sash'), kept(body, 'waist')
    arms = [col[n] for n in names if n.startswith(('upperarm', 'lowerarm', 'wrist'))]
    # The straw cords on his wrists are as yellow as the sash was: they belong to the arms.
    wrists = (abs(x) > .168 * H) & (z < .64 * H) & (z > .36 * H)
    sash, waist = np.where(wrists, 0, sash), np.where(wrists, 0, waist)

    # The sash: chest and back by height; the end hanging behind his arm swings from the shoulder.
    trunk = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01']
    rise = np.interp(z, np.linspace(.55, .80, 6) * H, np.arange(6))
    sw = np.zeros_like(w)
    for i, n in enumerate(trunk):
        sw[:, col[n]] = np.clip(1 - abs(rise - i), 0, 1)
    over = ss(.79 * H, .82 * H, z) * ss(.05 * H, .09 * H, x) * .45
    sw *= (1 - over)[:, None]
    sw[:, col['clavicle.L']] += over
    k = ss(.35, .65, sash)[:, None]
    w = w * (1 - k) + sw * k

    # The waist cloth: the pelvis holds it, shared down across both thighs.
    u = np.clip((.55 * H - z) / (.55 * H - .31 * H), 0, 1)
    legs = u ** 1.5 * .6
    left = ss(-.05 * H, .05 * H, x)
    ww = np.zeros_like(w)
    ww[:, col['root']] = 1 - legs
    ww[:, col['upperleg01.L']] = legs * left
    ww[:, col['upperleg01.R']] = legs * (1 - left)
    k = (ss(.35, .65, waist) * ss(.62 * H, .58 * H, z) * ss(.30 * H, .33 * H, z))[:, None]
    w = w * (1 - k) + ww * k

    # The trunk takes nothing from the arms below the armpit, nor the arms from the trunk.
    body_side = ss(.15 * H, .125 * H, abs(x)) * ss(.74 * H, .70 * H, z)
    w[:, arms] *= (1 - body_side)[:, None]
    far = (abs(x) > .165 * H) & (z < .70 * H) & (z > .36 * H) & (sash < .5)
    others = [i for i in range(len(names)) if i not in arms]
    w[np.ix_(far, others)] = 0
    # One skull: hair, jaw and face turn together.
    head = ss(.845 * H, .872 * H, z)[:, None]
    hw = np.zeros_like(w)
    hw[:, col['head']] = 1
    w = w * (1 - head) + hw * head

    lost = np.nonzero(w.sum(1) < 1e-6)[0]
    for i in lost:
        side = 'L' if x[i] > 0 else 'R'
        w[i, col[f'lowerarm01.{side}' if abs(x[i]) > .165 * H else 'spine03']] = 1
    np.put_along_axis(w, np.argsort(-w, axis=1)[:, 4:], 0, axis=1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    for j, n in enumerate(names):
        g = body.vertex_groups[n]
        g.remove(range(len(co)))
        for i in np.nonzero(w[:, j] > 1e-4)[0]:
            g.add([int(i)], float(w[i, j]), 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=.5, repeat=4)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('NEAKTA_WEIGHTS sash', int((sash > .5).sum()), 'waist', int((waist > .5).sum()), 'lost', len(lost), flush=True)


# How much of the performer's shifting about he keeps: the man looks round him by 50 degrees; the
# Neak Ta does not.
RESTLESS = .1


def clips(rig, marks):
    mapping = {'root': 'Hips', 'spine05': ('Hips', 'LowerBack', .5), 'spine04': 'LowerBack',
               'spine03': ('LowerBack', 'Spine', .5), 'spine02': 'Spine', 'spine01': 'Spine1',
               'neck01': 'Neck', 'neck02': ('Neck', 'Neck1', .5), 'neck03': 'Neck1', 'head': 'Head'}
    # His arms hang heavy, a little in from the sculptor's pose and clear of the cloth.
    rests = {}
    for s, side in (('L', 1), ('R', -1)):
        for b, inward in (('upperarm01', .10), ('lowerarm01', .13), ('wrist', .06)):
            bone = rig.data.bones[f'{b}.{s}']
            along = (Vector(bone.tail_local) - Vector(bone.head_local)).normalized()
            rests[bone.name] = along + Vector((-side * inward, 0, 0))
    hang = M.limp_arms(rig, rests)
    still = P.breath(rig)
    clip = M.Clip('79_73', 1.0, 7.3)
    M.make_loop(M.clean_stand(clip), 5.2)
    # He stands as he was sculpted, feet planted like a post's: only the trunk lives.
    planted = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones
               if b.name == 'root' or 'leg' in b.name or 'foot' in b.name}

    trunk = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones
             if b.name in mapping and b.name != 'root'}
    count = clip.count

    def extra(name, frame, q):
        if name in planted:
            return planted[name]
        if name in trunk:
            q = trunk[name].slerp(q if trunk[name].dot(q) >= 0 else -q, RESTLESS)
        # One breath to a cycle, so it closes.
        return still(name, frame * 30 * 5.2 / count, hang(name, frame, q))

    M.retarget(clip, rig, mapping, 'stand', 'root', HIP.z, travel=False, extra=extra)
    stand = bpy.data.actions['stand']
    first, last = stand.frame_range
    # The mocap man shifts his weight; this one's hips stay over his feet.
    M.assign(rig, stand)
    root = rig.pose.bones['root']
    for frame in range(int(first), int(last) + 1):
        root.location = (0, 0, 0)
        root.keyframe_insert('location', frame=frame)
    rig.animation_data.action = None
    print('CLIP stand', f'{(last - first) / 30:.2f}s', flush=True)
    walk_clip(rig, mapping, hang, still)


# How much of the leg's swing his arms answer with, and how far his head hangs (rad): a heavy
# old man with nowhere to hurry to.
ARM_SWING, HEAD_HANGS = .42, .10


def walk_clip(rig, mapping, hang, still):
    """`walk`: CMU 104_02, a plain upright walk, one looped cycle on the spot. The game plays it
    slowly and moves him at the pace of his planted foot (printed here)."""
    mapping = dict(mapping)
    for s, side in (('L', 'Left'), ('R', 'Right')):
        mapping[f'upperleg01.{s}'] = f'{side}UpLeg'
        mapping[f'lowerleg01.{s}'] = f'{side}Leg'
        mapping[f'foot.{s}'] = f'{side}Foot'
    clip = M.Clip('104_02', .5, 5.0)
    M.make_loop(M.clean_walk(clip), 2.2)
    down = Vector((0, 0, -1))
    # Each thigh's pitch, forward positive: the far arm swings with it.
    pitch = {s: [math.atan2(-(q @ down).y, -(q @ down).z) for q in clip.world[f'{side}UpLeg']]
             for s, side in (('L', 'Left'), ('R', 'Right'))}
    n = clip.count

    def extra(name, frame, q):
        q = still(name, 0, hang(name, 0, q))
        part = name.split('.')[0]
        if part in ('upperarm01', 'lowerarm01', 'wrist'):
            # Further down the arm answers later: weight, not a march.
            late = {'upperarm01': 2, 'lowerarm01': 5, 'wrist': 8}[part]
            swing = pitch['R' if name.endswith('L') else 'L'][(frame - late) % n]
            bend = .10 if part == 'lowerarm01' else 0
            q = Quaternion((1, 0, 0), -(swing * ARM_SWING + bend)) @ q
        if name == 'head':
            q = Quaternion((1, 0, 0), HEAD_HANGS) @ q
        return q

    M.retarget(clip, rig, mapping, 'walk', 'root', HIP.z, travel=False,
               feet=('foot.L', 'foot.R'), extra=extra)
    action = bpy.data.actions['walk']
    M.assign(rig, action)
    scene = bpy.context.scene
    # The last frame is the first again, so the cycle closes.
    scene.frame_set(1)
    first = {b.name: (b.location.copy(), b.rotation_quaternion.copy()) for b in rig.pose.bones}
    for b in rig.pose.bones:
        b.location, b.rotation_quaternion = first[b.name]
        b.keyframe_insert('rotation_quaternion', frame=n + 1)
    rig.pose.bones['root'].keyframe_insert('location', frame=n + 1)
    foot = {s: [] for s in 'LR'}
    for f in range(1, n + 1):
        scene.frame_set(f)
        for s in 'LR':
            foot[s].append(rig.pose.bones[f'foot.{s}'].head.copy())
    # The planted foot is the lower one; it goes back under him at the ground's speed.
    back = []
    for f in range(n):
        s = 'L' if foot['L'][f].z < foot['R'][f].z else 'R'
        back.append((foot[s][(f + 1) % n].y - foot[s][f].y) * 30)
    rig.animation_data.action = None
    print('CLIP walk', f'{n / 30:.3f}s', 'speed', f'{np.median(back):.3f} (mean {np.mean(back):.3f}) m/s',
          'strikes', P.strikes(rig, 'walk'), flush=True)


def build():
    if '--rig' not in sys.argv:
        bare()
    bpy.ops.wm.open_mainfile(filepath=str(BARE))
    scene = bpy.context.scene
    scene.render.fps = 30
    body = bpy.data.objects[f'{NAME}_body']
    rig, marks = build_rig(body)
    P.NAME = NAME
    P.bone_heat(body, rig)
    reshape_weights(body)
    for name in ('sash', 'waist'):
        body.data.attributes.remove(body.data.attributes[name])
    deform = body.modifiers.get('Armature') or body.modifiers.new('Armature', 'ARMATURE')
    deform.object = rig
    body.parent = rig
    clips(rig, marks)
    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.location = (0, 0, 0)
        b.rotation_quaternion = (1, 0, 0, 0)
    scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    bpy.ops.object.select_all(action='DESELECT')
    for o in (rig, body):
        o.select_set(True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_skins=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=True, export_morph=False,
                              export_extras=False, export_image_format='AUTO', export_cameras=False, export_lights=False)
    print('NEAKTA_EXPORTED', OUT, flush=True)


if __name__ == '__main__':
    build()
