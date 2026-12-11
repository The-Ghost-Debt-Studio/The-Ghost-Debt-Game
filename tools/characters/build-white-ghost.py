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
- the long black hair turns with the head at the scalp, more with the neck and chest below;
- each sleeve follows only its own arm (upper arm, forearm, the cuff with the hidden hand),
  and the dress beside it takes nothing from the arms, so a drifting elbow never drags the
  body of the dress with it.

She keeps her own face and colours (December 2026, the user: "same woman, original look"), but
her 4.8 M triangles were only ever thinned, and the face, the locks of hair and the folds went
with them ("the ghost model is lost so much detail"). `dress_her` unwraps the light body again,
with a third of the sheet for her head, and bakes the full sculpt on to it: colour, roughness,
and normals from both its carving and its own normal map. Her hair was carved as smooth locks
in one flat black, so `ghost_hair.py` combs single strands into them and lays loose ones over
them (the user: "detailed, realistic, especially hair").

Clips (30 fps, root in place; the game moves and turns her):
- stand: 79_73 standing still, the arms hanging limp, a slow deep breath over the chest.
- grieve: 79_71 "sad", standing in grief, the weight shifting, the head low; arms limp.
"""
import importlib.util
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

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
# Triangles kept from the 4.8 M-triangle source: the Preay's budget, which holds a face at
# the glass and the folds of the dress at headlamp distance.
TRIS = 84000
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
    dec = body.modifiers.new('decimate', 'DECIMATE')
    dec.ratio = TRIS / tris
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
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


def unwrap(body):
    """Islands laid out again: her face and the hair round it get the room they need."""
    import aged_bake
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
        face = abs(c.x) < .075 and 1.29 < c.z < 1.54 and c.y < -.02
        k = 2.6 if face else 1.45 if c.z > 1.12 and abs(c.x) < .2 else 1.0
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


def dress_her(body):
    """The full sculpt, in its own materials, baked on to the light body."""
    sys.path[:0] = [str(ROOT / 'tools/areas'), str(ROOT / 'tools/characters')]
    import aged_bake
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    if scene.world is None:
        scene.world = bpy.data.worlds.new('w')
    aged_bake.gpu(scene)
    unwrap(body)
    high = import_source()
    high.name = 'sculpt'
    own_materials(high)
    images = aged_bake.maps(high, body, SIZE, QUICK, cage=.006, reach=.018, near=(.0025, .006))
    bpy.data.objects.remove(high, do_unlink=True)
    body.data.materials[0].name = 'M_white_ghost'
    return images


def grow_hair(body, rig):
    """Strands combed into the baked maps, and the loose ones over them."""
    sys.path.insert(0, str(ROOT / 'tools/characters'))
    import ghost_hair
    images = {k: next(i for i in bpy.data.images if i.name.startswith(f'T_{NAME}_body') and i.name.endswith(end))
              for k, end in (('colour', '_BC'), ('normal', '_N'), ('orm', '_ORM'))}
    return ghost_hair.dress(body, rig, hair_vertices(body), images)


def clips(rig):
    hips = rig.data.bones['upperleg01.L'].head_local.z
    mapping = {'root': 'Hips', 'spine05': ('Hips', 'LowerBack', .5), 'spine04': 'LowerBack',
               'spine03': ('LowerBack', 'Spine', .5), 'spine02': 'Spine', 'spine01': 'Spine1',
               'neck01': 'Neck', 'neck02': ('Neck', 'Neck1', .5), 'neck03': 'Neck1', 'head': 'Head'}
    for s, S in (('L', 'Left'), ('R', 'Right')):
        mapping.update({f'upperleg01.{s}': f'{S}UpLeg', f'lowerleg01.{s}': f'{S}Leg', f'foot.{s}': f'{S}Foot'})
    feet = ('foot.L', 'foot.R')
    # The arms are left out of the mapping: they hang limp in their sleeves.
    hang = M.limp_arms(rig, {f'{b}.{s}': (Vector(rig.data.bones[f'{b}.{s}'].tail_local)
                                         - Vector(rig.data.bones[f'{b}.{s}'].head_local) + Vector((0, -.004, 0)))
                             for b in ('upperarm01', 'lowerarm01', 'wrist') for s in 'LR'})
    still = P.breath(rig)

    def limp(name, frame, q):
        return still(name, frame, hang(name, frame, q))

    stand = M.Clip('79_73', 1.0, 7.3)
    M.make_loop(M.clean_stand(stand), 5.2)
    M.retarget(stand, rig, mapping, 'stand', 'root', hips, travel=False, feet=feet, extra=limp)
    grieve = M.clean_stand(M.Clip('79_71', 1.0, 8.4))
    M.make_loop(grieve, 6.0)
    M.retarget(grieve, rig, mapping, 'grieve', 'root', hips, travel=False, feet=feet, extra=limp)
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
