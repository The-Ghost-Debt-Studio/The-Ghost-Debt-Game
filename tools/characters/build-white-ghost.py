"""The studio's white-dress ghost, rigged for the taxi ride: the same woman Sora meets in her
studio (the user's model, ~/Downloads/ghost-models/white-dress-ghost.glb, kept as
art-source/library/scans/white_dress_ghost.glb), given the Preay's skeleton and real human
stillness from the CMU Motion Capture Database (retargeted with tools/ep2/mocap.py).

    blender -b --factory-startup --python-exit-code 1 -P tools/characters/build-white-ghost.py
    npm run assets -- ep1/white_ghost

`--quick` bakes small; `--hair` keeps the last bake and only grows the hair and exports again.

The studio (StudioGhost.ts), the taxi and the village all use this one file. She
is a single surface: her long sleeves hang fused to the sides of the dress, so her arms never lift (that would tear the cloth between them); she stands, breathes,
shifts her weight and turns her head, and the game floats her (December 2026, the user:
"just let it stay still and floating across the road very fast").

The skeleton has build-preay.py's MakeHuman bone names (the game's MocapFigure finds its neck,
head, spine and arms by them) and is fitted to her from landmarks measured on the model.
Weights come from bone heat on a closed voxel copy (build-preay.bone_heat), then reshaped:
- the dress below the hips is one cloth shared between the pelvis and both thighs, so it
  sways and never parts between the knees; the bare feet follow their own feet;
- the face turns as one piece with the head, the hair against it too, more with the neck and
  chest below (`settle_hair`);
- each sleeve follows only its own arm (upper arm, forearm, the cuff with the hidden hand),
  and the dress beside it takes nothing from the arms, so a drifting elbow never drags the
  body of the dress with it.

She keeps her own face and colours (December 2026, the user: "same woman, original look"), but
her 4.8 M triangles were only ever thinned, and the face, the locks of hair and the folds went
with them ("the ghost model is lost so much detail"). `dress_her` unwraps the light body again,
with a sheet of her face's own beside the body's, and bakes the full sculpt on to it: colour, roughness,
and normals from both its carving and its own normal map. Her hair was carved as smooth locks
in one flat black, so `ghost_hair.py` combs single strands into them and lays loose ones over
them (the user: "detailed, realistic, especially hair"). The sculpt's own face is a blur at arm's
length, so `ghost_face.py` draws the skin on it: pores, veins, cracked lips, teeth, eyes (the user:
"higher texture on face").

Clips (30 fps, root in place; the game moves and turns her):
- stand (12 s): 79_73, calmed (`calm`): standing, her weight shifting slowly, the arms limp.
- grieve (10 s): 79_71 "sad", calmed: standing in grief, the head low; arms limp.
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
sys.path[:0] = [str(ROOT / 'tools/ep2')]
import mocap as M  # noqa: E402

_spec = importlib.util.spec_from_file_location('build_preay', ROOT / 'tools/characters/build-preay.py')
P = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P)

NAME = 'white_ghost'
SRC = ROOT / 'art-source/library/scans/white_dress_ghost.glb'
OUT = ROOT / f'art-export/ep1/{NAME}.glb'
BLEND = ROOT / 'art-source/characters/white-ghost/white_ghost.blend'
BARE = BLEND.with_name('white_ghost_bare.blend')

# A slight woman, a little taller than Sora's 1.58 m eye line once the hair is on top.
HEIGHT = 1.62
# Triangles kept from the 4.8 M-triangle source.
TRIS = 150000
# Her face, seen at arm's length, keeps six times what an even share would leave it.
FACE = (1.318, 1.552)
K = HEIGHT / 1.58           # the Preay's landmarks were measured on a 1.58 m scan
SIZE = 2048 if '--quick' in sys.argv else 4096
QUICK = '--quick' in sys.argv
HIP = .80 * K
KNEE = .445 * K
ANKLE = .075
SHOULDER = 1.30
NECK = 1.34
HEAD = 1.465
HEM = .062                  # the dress's hem; the bare feet are below it
SLEEVE_END = .615           # the cuffs, the hands hidden inside them
SLEEVE_TOP = 1.16           # armpit height: above it the sleeve is the shoulder
CORE = .178                 # half-width of the dress body beside the sleeves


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
    # Her own height, the soles on the ground, the dress's waist over the origin. She already
    # faces -Y with her left at +X, as the clips and the game's rigs do.
    co = coords(body)
    s = HEIGHT / (co[:, 2].max() - co[:, 2].min())
    co = co * s
    waist = co[(co[:, 2] > .8) & (co[:, 2] < 1.1)]
    centre = Vector(((waist[:, 0].min() + waist[:, 0].max()) / 2,
                     (waist[:, 1].min() + waist[:, 1].max()) / 2, co[:, 2].min()))
    body.data.transform(Matrix.Translation(-centre) @ Matrix.Scale(s, 4))
    body.name = body.data.name = f'{NAME}_body'
    mat = body.data.materials[0]
    mat.name = 'M_white_ghost'
    for node in mat.node_tree.nodes:
        if node.type != 'TEX_IMAGE':
            continue
        name = node.image.name
        node.image.name = ('T_white_ghost_BC' if 'basecolor' in name else
                           'T_white_ghost_N' if 'normal' in name else 'T_white_ghost_RM')
    return body


def retopologise(body):
    """Welds the glTF's UV-seam splits (the seams stay in the UVs) and collapses the 4.8 M
    triangles to TRIS, smooth shaded."""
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
    # The collapse spends its triangles where the weight is: her features first, then the locks.
    # A little weight goes a long way: at .02 her face alone takes half of them.
    co = coords(body)
    head = (abs(co[:, 0]) < .07) & (co[:, 1] < -.035) & (co[:, 2] > 1.33) & (co[:, 2] < FACE[1])
    group = body.vertex_groups.new(name='detail')
    group.add(np.nonzero(head)[0].tolist(), .002, 'REPLACE')
    group.add(np.nonzero(~head & (co[:, 2] > 1.1))[0].tolist(), .0003, 'REPLACE')
    dec = body.modifiers.new('decimate', 'DECIMATE')
    dec.vertex_group = 'detail'
    dec.invert_vertex_group = True
    dec.vertex_group_factor = 1.0
    dec.ratio = TRIS / tris
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    body.vertex_groups.clear()
    for p in me.polygons:
        p.use_smooth = True
    print('GHOST_DECIMATED', tris, '->', len(me.polygons), 'verts', len(me.vertices), flush=True)


def arm_landmarks(co, side):
    """Wrist and cuff from the sleeve hanging beside the dress: the wrist a hand's length
    above the cuff, at the sleeve's own centre."""
    sleeve = co[(co[:, 0] * side > CORE + .02) & (co[:, 2] > SLEEVE_END) & (co[:, 2] < SLEEVE_END + .14)]
    centre = sleeve.mean(0)
    wrist = Vector((centre[0], centre[1], SLEEVE_END + .095))
    tip = Vector((centre[0], centre[1], SLEEVE_END + .005))
    top = co[(co[:, 0] * side > .1) & (co[:, 2] > SHOULDER - .04) & (co[:, 2] < SHOULDER + .02)]
    shoulder = Vector((side * (abs(top[:, 0]).max() - .05), float(np.median(top[:, 1])) + .01, SHOULDER))
    return shoulder, wrist, tip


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

    y = .012
    bone('root', (0, y, .86 * K), (0, y, .95 * K))
    spine = [v * K for v in (.95, 1.02, 1.09, 1.16, 1.23)] + [SHOULDER + .01]
    parent = 'root'
    for i, n in enumerate(['spine05', 'spine04', 'spine03', 'spine02', 'spine01']):
        lean = .006 * i
        parent = bone(n, (0, y + lean, spine[i]), (0, y + lean + .006, spine[i + 1]), parent, i > 0)
    neck = [NECK, NECK + (HEAD - NECK) * .33, NECK + (HEAD - NECK) * .66, HEAD]
    parent = 'spine01'
    for i, n in enumerate(['neck01', 'neck02', 'neck03']):
        parent = bone(n, (0, .03 - .008 * i, neck[i]), (0, .022 - .008 * i, neck[i + 1]), parent, i > 0)
    bone('head', (0, .006, HEAD), (0, .006, HEIGHT), 'neck03', True)
    marks = {}
    for side, s in ((1, 'L'), (-1, 'R')):
        shoulder, wrist, tip = arm_landmarks(co, side)
        elbow = shoulder.lerp(wrist, .5) + Vector((0, .028, 0))
        marks[s] = (shoulder, elbow, wrist, tip)
        bone(f'clavicle.{s}', (.025 * side, -.005, SHOULDER - .02), shoulder, 'spine01')
        bone(f'upperarm01.{s}', shoulder, elbow, f'clavicle.{s}', True)
        bone(f'lowerarm01.{s}', elbow, wrist, f'upperarm01.{s}', True)
        bone(f'wrist.{s}', wrist, tip, f'lowerarm01.{s}', True)
        x = .082 * K * side
        bone(f'upperleg01.{s}', (x, .0, HIP), (x * .95, -.004, KNEE), 'root')
        bone(f'lowerleg01.{s}', (x * .95, -.004, KNEE), (x * .9, .03, ANKLE), f'upperleg01.{s}', True)
        bone(f'foot.{s}', (x * .9, .03, ANKLE), (x * 1.05, -.13, .015), f'lowerleg01.{s}', True)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('GHOST_ARMS', {s: [tuple(round(c, 3) for c in v) for v in m] for s, m in marks.items()}, flush=True)
    return rig, marks


def hair_mask(body):
    """Hair: the near-black texels of her colour map, read through each vertex's UV."""
    mat = body.data.materials[0]
    tex = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image.name == 'T_white_ghost_BC').image
    w, h = tex.size
    px = np.empty(w * h * 4, dtype=np.float32)
    tex.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    lum_px = .2126 * px[..., 0] + .7152 * px[..., 1] + .0722 * px[..., 2]
    me = body.data
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    vi = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', vi)
    x = np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)
    y = np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1)
    lum = np.full(len(me.vertices), 1.0)
    np.minimum.at(lum, vi, lum_px[y, x])
    return lum


def reshape_weights(body, rig, marks):
    co = coords(body)
    w, names = P.weights(body)
    col = {n: i for i, n in enumerate(names)}
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    ss = P.smoothstep
    lum = hair_mask(body)

    # The sleeves: within a sleeve's reach of its arm, outside the dress body, below the shoulder.
    sleeve_share = np.zeros(len(co))
    arm_w = np.zeros_like(w)
    for s, side in (('L', 1), ('R', -1)):
        shoulder, elbow, wrist, tip = (np.array(v) for v in marks[s])
        out = ss(CORE - .006, CORE + .026, x * side) * (z > SLEEVE_END - .03) * ss(SLEEVE_TOP + .1, SLEEVE_TOP - .04, z)
        sleeve_share = np.maximum(sleeve_share, out)
        # How far down the arm each vertex is: 0 at the shoulder, 1 at the wrist, past it the cuff.
        axis = wrist - shoulder
        u = np.clip(((co - shoulder) @ axis) / (axis @ axis), 0, 1.3)
        lower = ss(.38, .62, u)
        hand = ss(1.0, 1.12, u)
        upper = 1 - lower
        clav = upper * ss(.22, 0, u) * .3
        arm_w[:, col[f'clavicle.{s}']] += out * clav
        arm_w[:, col[f'upperarm01.{s}']] += out * (upper - clav)
        arm_w[:, col[f'lowerarm01.{s}']] += out * lower * (1 - hand)
        arm_w[:, col[f'wrist.{s}']] += out * lower * hand

    # The dress below the hips (as build-preay.py): the pelvis keeps a share all the way down,
    # the rest split smoothly across both thighs so it never parts between the knees.
    dress = (z > HEM + .005) & (z < HIP + .06)
    u = np.clip((HIP + .06 - z) / (HIP + .06 - HEM), 0, 1)
    pelvis = .45 + .55 * np.clip(1 - u / .42, 0, 1) ** 1.4
    left = ss(-.16, .16, x)
    new = np.zeros_like(w)
    new[:, col['root']] = pelvis
    new[:, col['upperleg01.L']] = (1 - pelvis) * left
    new[:, col['upperleg01.R']] = (1 - pelvis) * (1 - left)
    keep = ss(HIP - .02, HIP + .06, z)[:, None]
    w[dress] = (w * keep + new * (1 - keep))[dress]

    # Bare feet under the hem: each to its own foot and shin.
    feet = z <= HEM + .005
    fw = np.zeros_like(w)
    toe = ss(.045, -.02, y) * ss(.09, .02, z)
    for s, mask in (('L', x > 0), ('R', x <= 0)):
        fw[mask, col[f'foot.{s}']] = np.maximum(toe[mask], .35)
        fw[mask, col[f'lowerleg01.{s}']] = 1 - np.maximum(toe[mask], .35)
    w[feet] = fw[feet]

    # The long black hair: the scalp with the head, the locks lower down more with the neck
    # and chest (the hair over her face goes with her head).
    hair = (lum < .07) & (z > 1.05) & (sleeve_share < .5)
    body.data.attributes.new('hair', 'FLOAT', 'POINT').data.foreach_set('value', hair.astype(np.float32))
    head = ss(1.2, 1.45, z)
    neck = (1 - head) * ss(1.06, 1.24, z) * .6
    chest = 1 - head - neck
    hw = np.zeros_like(w)
    hw[:, col['head']] = head
    hw[:, col['neck02']] = neck
    hw[:, col['spine01']] = chest * .7
    hw[:, col['spine02']] = chest * .3
    w[hair] = hw[hair]

    # The body of the dress takes nothing from the arms; the sleeves only their own arm.
    arms = [col[n] for n in names if n.startswith(('clavicle', 'upperarm', 'lowerarm', 'wrist'))]
    torso_part = w.copy()
    torso_part[:, arms] = 0
    torso_sum = torso_part.sum(1, keepdims=True)
    # Anything left with no trunk weight follows the chest.
    torso_part[torso_sum[:, 0] < 1e-6, col['spine02']] = 1
    torso_part /= np.maximum(torso_part.sum(1, keepdims=True), 1e-9)
    below_shoulder = (z < SHOULDER - .02)[:, None]
    body_w = np.where(below_shoulder & ~hair[:, None], torso_part, w)
    w = body_w * (1 - sleeve_share[:, None]) + arm_w

    empty = np.nonzero(w.sum(1) < 1e-6)[0]
    for i in empty:
        w[i, col['spine03']] = 1
    np.put_along_axis(w, np.argsort(-w, axis=1)[:, 4:], 0, axis=1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    for g in body.vertex_groups:
        g.remove(range(len(body.data.vertices)))
    for j, n in enumerate(names):
        g = body.vertex_groups[n]
        for i in np.nonzero(w[:, j] > 1e-4)[0]:
            g.add([int(i)], float(w[i, j]), 'REPLACE')
    print('GHOST_WEIGHTS dress', int(dress.sum()), 'feet', int(feet.sum()), 'hair', int(hair.sum()),
          'sleeves', int((sleeve_share > .5).sum()), 'unweighted', len(empty), flush=True)


def smooth_weights(body):
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=.5, repeat=3)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def own_materials(high):
    """The sculpt's own colours, roughness and normals, as she was made: nothing is repainted."""
    sys.path.insert(0, str(ROOT / 'tools/areas'))
    from aged_bake import Nodes, SURFACES
    images = {n.image.name.split('.')[0]: n.image for n in high.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'}
    mat = bpy.data.materials.new('ghost_sculpt')
    mat.use_nodes = True
    g = Nodes(mat)
    uv = g.new('ShaderNodeTexCoord').outputs['UV']

    def sheet(name):
        tex = g.new('ShaderNodeTexImage', interpolation='Cubic')
        tex.image = images[f'T_white_ghost_{name}']
        g.link(uv, tex.inputs[0])
        return tex.outputs[0]

    colour = sheet('BC')
    channels = g.new('ShaderNodeSeparateColor')
    g.link(sheet('RM'), channels.inputs[0])
    rough = channels.outputs[1]
    fine = g.new('ShaderNodeNormalMap')
    g.link(sheet('N'), fine.inputs['Color'])
    emit = g.new('ShaderNodeEmission')
    bsdf = g.new('ShaderNodeBsdfPrincipled')
    g.link(colour, bsdf.inputs['Base Color'])
    g.link(rough, bsdf.inputs['Roughness'])
    g.link(fine.outputs[0], bsdf.inputs['Normal'])
    out = g.new('ShaderNodeOutputMaterial')
    g.link(bsdf.outputs[0], out.inputs[0])
    SURFACES.clear()
    SURFACES[mat] = dict(nodes=g, emit=emit, bsdf=bsdf, out=out, colour=colour, rough=rough, metal=0.0)
    high.data.materials.clear()
    high.data.materials.append(mat)


def hair_vertices(body):
    """The mask kept by reshape_weights (the colour map it was read from has been replaced)."""
    values = np.empty(len(body.data.vertices), np.float32)
    body.data.attributes['hair'].data.foreach_get('value', values)
    body.data.attributes.remove(body.data.attributes['hair'])
    return values > .5


def settle_hair(body, hair):
    """How the hair and the face under it move. The sculpt is one skin, cheek and hair and dress
    joined, so whatever is said of one vertex must be nearly true of the next, or a tilt of her
    head draws it out in smears and spikes. So: her face turns as one piece with her head; the hair
    against it goes with it, the hair against the dress with the dress, and between them its share
    of each changes only with distance. Four bones in all, so that none is cut off at the limit."""
    from mathutils.kdtree import KDTree
    ss = P.smoothstep
    co = coords(body)
    w, names = P.weights(body)
    col = {n: j for j, n in enumerate(names)}
    x, y, z = co.T

    def merged(v):
        out = np.zeros_like(v)
        for n, j in col.items():
            side = n[-2:]
            to = ('head' if n == 'head' else 'neck02' if n.startswith('neck')
                  else f'clavicle{side}' if n.startswith(('clavicle', 'upperarm', 'lowerarm', 'wrist')) else 'spine01')
            out[:, col[to]] += v[:, j]
        return out

    def nearest(mask):
        ids = np.nonzero(mask)[0]
        tree = KDTree(len(ids))
        for i in ids:
            tree.insert(co[i], int(i))
        tree.balance()
        return tree

    face = np.zeros_like(w)
    face[:, col['head']] = ss(1.315, 1.365, z)
    face[:, col['neck02']] = 1 - face[:, col['head']]
    skin = ~hair & (abs(x) < .088) & (y < .01) & (z > 1.30)
    cloth = ~hair & ~skin & (z > 1.0) & (z < 1.36)
    with_face, with_dress, dress = nearest(skin & (z > 1.325)), nearest(cloth), merged(w)
    k = ss(1.30, 1.33, z[skin])[:, None]
    w[skin] = w[skin] * (1 - k) + face[skin] * k
    w[hair] = dress[hair]
    for i in np.nonzero(hair & (z > 1.0))[0]:
        near = with_dress.find_n(co[i], 8)
        own = w[i] * 1
        k = float(ss(.06, .004, near[0][2]))
        own = own * (1 - k) + dress[[n[1] for n in near]].mean(0) * k
        k = float(ss(.1, .006, with_face.find(co[i])[2]))
        w[i] = own * (1 - k) + face[i] * k
    edges = np.empty(len(body.data.edges) * 2, np.int64)
    body.data.edges.foreach_get('vertices', edges)
    a, b = edges.reshape(-1, 2).T
    links = np.maximum(np.bincount(edges, minlength=len(co)), 1)
    for j in np.nonzero(w[hair].max(0) > 0)[0]:
        for _ in range(40):
            around = np.bincount(a, w[b, j], len(co)) + np.bincount(b, w[a, j], len(co))
            w[hair, j] = (w[hair, j] + around[hair] / links[hair]) * .5
    np.put_along_axis(w, np.argsort(-w, axis=1)[:, 4:], 0, axis=1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    for j, n in enumerate(names):
        g = body.vertex_groups[n]
        g.remove(range(len(co)))
        for i in np.nonzero(w[:, j] > 1e-4)[0]:
            g.add([int(i)], float(w[i, j]), 'REPLACE')


def unwrap(part, face):
    """Islands laid out again, one sheet to each part."""
    import aged_bake
    me = part.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    part.select_set(True)
    bpy.context.view_layer.objects.active = part
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0015, area_weight=.4, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    aged_bake.part_overlaps(me)
    # Scale each island by where it is on her before they are packed.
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
        if face:
            # Her features before the locks at the sides of them.
            k = 1.5 if abs(c.x) < .052 and c.y < -.045 and c.z > 1.345 else 1.0
        else:
            k = 1.8 if c.z > 1.12 and abs(c.x) < .2 else 1.0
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


def face_part(body):
    """Her face, mouth and throat, and the fringe lying on them: the triangles with a sheet of
    their own."""
    me = body.data
    c = np.empty(len(me.polygons) * 3)
    n = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get('center', c)
    me.polygons.foreach_get('normal', n)
    c, n = c.reshape(-1, 3), n.reshape(-1, 3)
    mouth = (abs(c[:, 0]) < .04) & (c[:, 1] < -.03) & (c[:, 2] > 1.36) & (c[:, 2] < 1.475)
    front = (abs(c[:, 0]) < .076) & (c[:, 1] < -.012) & (n[:, 1] < .3)
    return (front | mouth) & (c[:, 2] > FACE[0]) & (c[:, 2] < FACE[1])


def dress_her(body):
    """The full sculpt, in its own materials, baked on to the light body: one set of maps for her
    face alone, one for the rest of her."""
    sys.path[:0] = [str(ROOT / 'tools/areas'), str(ROOT / 'tools/characters')]
    import aged_bake
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    if scene.world is None:
        scene.world = bpy.data.worlds.new('w')
    aged_bake.gpu(scene)
    me = body.data
    face = face_part(body)
    print('GHOST_FACE tris', int(face.sum()), 'of', len(face), flush=True)
    normals = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', normals)
    normals = normals.reshape(-1, 3)
    starts = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get('loop_start', starts)
    if 'whole' in me.attributes:
        me.attributes.remove(me.attributes['whole'])
    me.attributes.new('whole', 'INT', 'FACE').data.foreach_set('value', np.arange(len(face), dtype=np.int32))

    high = import_source()
    high.name = 'sculpt'
    own_materials(high)
    uvs = np.zeros((len(me.loops), 2), np.float32)
    skins = []
    for name, mask in ((f'{NAME}_body', ~face), (f'{NAME}_face', face)):
        part = body.copy()
        part.data = me.copy()
        part.name = part.data.name = 'part'
        bpy.context.scene.collection.objects.link(part)
        part.parent = None
        part.modifiers.clear()
        bm = bmesh.new()
        bm.from_mesh(part.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~mask)[0]], context='FACES')
        bm.to_mesh(part.data)
        bm.free()
        unwrap(part, mask is face)
        ids = np.empty(len(part.data.polygons), np.int32)
        part.data.attributes['whole'].data.foreach_get('value', ids)
        corners = (starts[ids][:, None] + np.arange(3)).ravel()
        # Lit as the whole she is cut from, or the cut shows as a line round her face.
        part.data.normals_split_custom_set(normals[corners])
        body.name = 'whole'
        part.name = name
        aged_bake.maps(high, part, SIZE, QUICK, cage=.006, reach=.018, near=(.0025, .006))
        own = np.empty(len(part.data.loops) * 2, np.float32)
        part.data.uv_layers[0].data.foreach_get('uv', own)
        uvs[corners] = own.reshape(-1, 2)
        skin = part.data.materials[0]
        skins.append(skin)
        bpy.data.objects.remove(part, do_unlink=True)
    body.name = f'{NAME}_body'
    bpy.data.objects.remove(high, do_unlink=True)
    me.attributes.remove(me.attributes['whole'])
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uvs.ravel())
    me.materials.clear()
    for skin, name in zip(skins, ('M_white_ghost', 'M_white_ghost_face')):
        skin.name = name
        me.materials.append(skin)
    me.polygons.foreach_set('material_index', face.astype(np.int32))
    me.update()


def painted(body, slot, image):
    """How light the sheet of `slot` is at each vertex (1 where it has none)."""
    me, size = body.data, image.size[0]
    px = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(px)
    luma = px.reshape(size, size, 4)[..., :3] @ np.array((.2126, .7152, .0722), np.float32)
    out = np.ones(len(me.vertices), np.float32)
    uv = me.uv_layers[0].data
    for p in me.polygons:
        if p.material_index == slot:
            for v, l in zip(p.vertices, p.loop_indices):
                u, w = uv[l].uv
                out[v] = luma[int(w * size) % size, int(u * size) % size]
    return out


def grow_hair(body, rig):
    """Strands combed into the baked maps, and the loose ones over them."""
    sys.path.insert(0, str(ROOT / 'tools/characters'))
    import ghost_face
    import ghost_hair
    me, co = body.data, coords(body)
    shaped = ghost_face.shape(co, ghost_hair.arrays(body)[2], [tuple(p.vertices) for p in me.polygons])
    moved = np.clip(np.linalg.norm(shaped - co, axis=1) / .0012 - .25, 0, 1)
    me.attributes.new('moved', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.repeat(moved, 3).astype(np.float32))
    me.vertices.foreach_set('co', shaped.ravel())
    me.update()
    print('FACE_SHAPED', int((moved > 0).sum()), 'vertices', flush=True)
    images = [{k: next(i for i in bpy.data.images if i.name.startswith(f'T_{NAME}_{part}') and i.name.endswith(end))
               for k, end in (('colour', '_BC'), ('normal', '_N'), ('orm', '_ORM'))} for part in ('body', 'face')]
    hair = ghost_hair.whole(hair_vertices(body), body)
    hair |= ghost_face.unread_hair(coords(body), painted(body, 1, images[1]['colour']))
    _, normals, edges = ghost_hair.arrays(body)
    ends = ghost_face.tips(coords(body), normals, edges, [tuple(p.vertices) for p in me.polygons]) & ~hair
    print('FRINGE_TIPS', int(ends.sum()), flush=True)
    hair |= ends
    settle_hair(body, hair)
    strands = ghost_hair.dress(body, rig, hair, images)
    me.attributes.remove(me.attributes['moved'])
    # Cloth, skin and hair take the light each in its own way (whiteGhostLook.ts), from the same
    # two sheets: the locks and feet stay in the body's material.
    corner = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', corner)
    tris = corner.reshape(-1, 3)
    slot = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', slot)
    locks = (hair & ~ghost_hair.in_mouth(coords(body)))[tris].sum(1) >= 2
    high = coords(body)[tris][:, :, 2].mean(1)
    for part, name, faces in ((0, 'M_white_ghost_dress', (slot == 0) & ~locks & (high > .058)),
                              (1, 'M_white_ghost_locks', (slot == 1) & locks)):
        own = me.materials[part].copy()
        own.name = name
        # Unlike its twin in something besides its name, or the packing makes them one again.
        own.use_backface_culling = not me.materials[part].use_backface_culling
        me.materials.append(own)
        slot[faces] = len(me.materials) - 1
        print('GHOST_PART', name, int(faces.sum()), flush=True)
    me.polygons.foreach_set('material_index', slot)
    me.update()
    return strands


def calm(clip, seconds, gain, sigma):
    """Takes the performer's nerves out of a looped clip. Both takes are of somebody frightened,
    who jerks round 30-45 degrees and back within a second: here the loop is smoothed round its
    own seam (`sigma` seconds), each turn kept to `gain` of its size about her usual pose, and
    the whole slowed to last `seconds`, so what is left is a slow uneasy shifting of her weight."""
    n, count = clip.count, round(seconds * clip.fps)
    reach = np.arange(-n, n + 1)
    kernel = np.exp(-.5 * (reach / (sigma * clip.fps)) ** 2)
    kernel /= kernel.sum()
    at = np.arange(count) * n / count

    def smooth(v):
        v = sum(k * np.roll(v, -r, axis=0) for k, r in zip(kernel, reach))
        i = np.floor(at).astype(int)
        t = (at - i)[:, None]
        p0, p1, p2, p3 = (v[(i + d) % n] for d in (-1, 0, 1, 2))
        return .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2
                     + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)

    for name, turns in clip.world.items():
        q = np.array([tuple(t) for t in turns])
        q *= np.where(q @ q[0] < 0, -1, 1)[:, None]
        usual = Quaternion(q.mean(0)).normalized()
        clip.world[name] = [usual.slerp(Quaternion(v).normalized(), gain) for v in smooth(q)]
    usual = clip.root.mean(0)
    clip.root = usual + (smooth(clip.root) - usual) * gain
    clip.count = count


def living(rig, count):
    """An `extra` for retarget: limp arms that sway a little, and a slow breath in her chest and
    shoulders. Everything turns a whole number of times in the clip, so it loops unseen."""
    arm = rig.data
    rest = {b.name: b.matrix_local.to_quaternion() for b in arm.bones}
    hang, lag = {}, {}
    for i, b in enumerate(f'{b}.{s}' for s in 'LR' for b in ('upperarm01', 'lowerarm01', 'wrist')):
        bone = arm.bones[b]
        along = (bone.tail_local - bone.head_local).normalized()
        down = (bone.tail_local - bone.head_local + Vector((0, -.004, 0))).normalized()
        turn = along.rotation_difference(down)
        hang[b] = hang[bone.parent.name].inverted() @ turn if bone.parent.name in hang else turn
        lag[b] = i % 3 * .7 + i // 3 * 2.1
    chest = {'spine03': .25, 'spine02': .45, 'spine01': .35, 'clavicle.L': .5, 'clavicle.R': .5, 'neck01': -.4}
    breaths = round(count / 30 / 4)

    def extra(name, frame, q):
        u = 2 * math.pi * frame / count
        if name in hang:
            sway = Quaternion((1, 0, 0), math.radians(1.5) * math.sin(2 * u - lag[name]))
            return q @ rest[name].inverted() @ hang[name] @ sway @ rest[name]
        if name in chest:
            axis = Vector((1, 0, 0)) if name[0] != 'c' else Vector((0, -1 if name[-1] == 'L' else 1, 0))
            lift = math.radians(1.8) * chest[name] * (.5 + .5 * math.sin(breaths * u))
            return Quaternion(axis, lift) @ q
        return q
    return extra


def clips(rig):
    hips = rig.data.bones['upperleg01.L'].head_local.z
    mapping = {'root': 'Hips', 'spine05': ('Hips', 'LowerBack', .5), 'spine04': 'LowerBack',
               'spine03': ('LowerBack', 'Spine', .5), 'spine02': 'Spine', 'spine01': 'Spine1',
               'neck01': 'Neck', 'neck02': ('Neck', 'Neck1', .5), 'neck03': 'Neck1', 'head': 'Head'}
    for s, S in (('L', 'Left'), ('R', 'Right')):
        mapping.update({f'upperleg01.{s}': f'{S}UpLeg', f'lowerleg01.{s}': f'{S}Leg', f'foot.{s}': f'{S}Foot'})
    feet = ('foot.L', 'foot.R')
    for name, take, seconds, gain, sigma in (('stand', ('79_73', 1.0, 7.3, 5.2), 12.0, .3, .42),
                                             ('grieve', ('79_71', 1.0, 8.4, 6.0), 10.0, .6, .34)):
        clip = M.clean_stand(M.Clip(*take[:3]))
        M.make_loop(clip, take[3])
        calm(clip, seconds, gain, sigma)
        # The arms are left out of the mapping: they hang limp in their sleeves.
        M.retarget(clip, rig, mapping, name, 'root', hips, travel=False, feet=feet,
                   extra=living(rig, clip.count))
    for name in ('stand', 'grieve'):
        first, last = bpy.data.actions[name].frame_range
        print('CLIP', name, f'{(last - first) / 30:.2f}s', flush=True)


def bare():
    """Her body, skeleton and baked maps, before the hair: the slow half, kept in BARE."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.data.collections.new(NAME)
    bpy.context.scene.collection.children.link(coll)
    body = import_source()
    retopologise(body)
    rig, marks = build_rig(body)
    P.NAME = NAME
    P.bone_heat(body, rig)
    reshape_weights(body, rig, marks)
    smooth_weights(body)
    dress_her(body)
    for m in list(bpy.data.materials):
        if not m.users:
            bpy.data.materials.remove(m)
    for img in list(bpy.data.images):
        if not img.users:
            bpy.data.images.remove(img)
    BARE.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BARE))


def build():
    if '--hair' not in sys.argv:
        bare()
    bpy.ops.wm.open_mainfile(filepath=str(BARE))
    scene = bpy.context.scene
    scene.render.fps = 30
    coll = bpy.data.collections[NAME]
    body = bpy.data.objects[f'{NAME}_body']
    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    sys.path.insert(0, str(ROOT / 'tools/areas'))
    import aged_bake
    aged_bake.gpu(scene)
    hair = grow_hair(body, rig)
    for o in (body, hair):
        deform = o.modifiers.get('Armature') or o.modifiers.new('Armature', 'ARMATURE')
        deform.object = rig
        deform.use_deform_preserve_volume = True
        o.parent = rig
    for o in (rig, body, hair):
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    clips(rig)
    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.location = (0, 0, 0)
        b.rotation_quaternion = (1, 0, 0, 0)
    scene.frame_set(1)
    for img in bpy.data.images:
        if img.source == 'FILE':
            img.pack()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    bpy.ops.object.select_all(action='DESELECT')
    for o in coll.all_objects:
        o.select_set(True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_skins=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=True, export_morph=False,
                              export_extras=False, export_image_format='AUTO', export_cameras=False, export_lights=False)
    print('GHOST_EXPORTED', OUT, flush=True)


if __name__ == '__main__':
    build()
