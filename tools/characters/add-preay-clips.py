"""Adds the Preay's everyday movements to her finished model (art-source/characters/preay/
preay.blend, after build-preay.py and grade-preay-photoreal.py), without rebuilding her:
the scan, its grade and the wet hair cards stay exactly as they are.

The village sees her doing what a woman of the house did, not posing (Nov 29, 2026, the
user: "very like real human being"). Real performances from the CMU Motion Capture
Database (subject 79, the same performer as her `stand`), retargeted by tools/ep2/mocap.py:
- comb: her standing performance (79_73) with her long hair drawn over her left shoulder and
  her right hand drawing a comb down it at the chest (keyed over the mocap). 79_84 "combing
  hair" raises both arms above the head, and the scan's dress (one surface with her arms)
  tears into wings; `--probe` still lists it.
- grieve: 79_71 "sad", standing still in grief, the weight shifting, the head low.
- carry: her walk (104_02) with the right arm carrying an unlit lamp by its bail: the arm
  held a little forward, the elbow bent, the swing damped; the left arm swings as before.
It also relaxes her hands: the scan's fingers are splayed like claws; they are curled
gently together, as a living hand hangs.

blender -b --factory-startup --python-exit-code 1 -P tools/characters/add-preay-clips.py
Then: npm run assets -- ep1/preay
`-- --probe` prints where her hands and head go in each source clip instead.
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'tools/ep2')]
import mocap as M  # noqa: E402

BLEND = ROOT / 'art-source/characters/preay/preay.blend'
OUT = ROOT / 'art-export/ep1/preay.glb'
FACTS = ROOT / 'src/episodes/ep1/data/preayClips.ts'
PROBE = '--probe' in sys.argv


def mappings(rig):
    mapping = {'root': 'Hips', 'spine05': ('Hips', 'LowerBack', .5), 'spine04': 'LowerBack',
               'spine03': ('LowerBack', 'Spine', .5), 'spine02': 'Spine', 'spine01': 'Spine1',
               'neck01': 'Neck', 'neck02': ('Neck', 'Neck1', .5), 'neck03': 'Neck1', 'head': 'Head'}
    for s, S in (('L', 'Left'), ('R', 'Right')):
        mapping.update({f'upperleg01.{s}': f'{S}UpLeg', f'lowerleg01.{s}': f'{S}Leg', f'foot.{s}': f'{S}Foot',
                        f'clavicle.{s}': f'{S}Shoulder', f'upperarm01.{s}': f'{S}Arm',
                        f'lowerarm01.{s}': f'{S}ForeArm', f'wrist.{s}': f'{S}Hand'})
    # As build-preay.py: the collarbones (and, walking, the hands) keep her own rest.
    no_clav = {k: v for k, v in mapping.items() if not k.startswith('clavicle')}
    walking = {k: v for k, v in no_clav.items() if not k.startswith('wrist')}
    return mapping, no_clav, walking


def track(rig, action, bones):
    """Armature-space heads of `bones` at every frame of `action`."""
    M.assign(rig, action)
    first, last = (int(v) for v in action.frame_range)
    out = {b: [] for b in bones}
    for f in range(first, last + 1):
        bpy.context.scene.frame_set(f)
        for b in bones:
            pb = rig.pose.bones[b]
            out[b].append(tuple(pb.tail if b.startswith('wrist') else pb.head))
    rig.animation_data.action = None
    return {b: np.array(v) for b, v in out.items()}


def probe(rig, hips):
    mapping, no_clav, walking = mappings(rig)
    for name, src in (('probe_comb', '79_84'), ('probe_sad', '79_71')):
        clip = M.clean_stand(M.Clip(src))
        M.retarget(clip, rig, no_clav, name, 'root', hips, travel=False, feet=('foot.L', 'foot.R'))
        t = track(rig, bpy.data.actions[name], ['wrist.L', 'wrist.R', 'head', 'neck01'])
        print('PROBE', src, f'{clip.count / 30:.1f}s', flush=True)
        for f in range(0, clip.count, 15):
            wl, wr, hd, nk = (t[b][f] for b in ('wrist.L', 'wrist.R', 'head', 'neck01'))
            lean = math.degrees(math.atan2(-(hd[1] - nk[1]), hd[2] - nk[2]))
            print(f'  {f / 30:5.1f}s  L hand z {wl[2]:.2f} y {wl[1]:+.2f}   R hand z {wr[2]:.2f} y {wr[1]:+.2f}'
                  f'   head z {hd[2]:.2f} bow {lean:+.0f}°', flush=True)


def relax_hands(body, rig):
    """Curls the scan's splayed fingers gently in and together, about the knuckles of each
    hand: beyond the knuckles each point turns towards the palm by up to 38° with its
    distance, and its sideways spread closes by a third. Only the hand's own vertices move
    (those weighted to the wrist), so the arm and dress are untouched."""
    arm = rig.data
    group = {g.name: g.index for g in body.vertex_groups}
    co = np.empty(len(body.data.vertices) * 3)
    body.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    moved = 0
    for s in 'LR':
        wb = arm.bones[f'wrist.{s}']
        wrist = Vector(wb.head_local)
        tip = Vector(wb.tail_local)
        along = (tip - wrist).normalized()
        gi = group.get(f'wrist.{s}')
        if gi is None:
            continue
        weight = np.zeros(len(co))
        for v in body.data.vertices:
            for g in v.groups:
                if g.group == gi:
                    weight[v.index] = g.weight
        sel = np.where(weight > .35)[0]
        if not len(sel):
            continue
        rel = co[sel] - np.array(wrist)
        d = rel @ np.array(along)
        reach = d.max()
        knuckle = reach * .42
        # The palm faces the thigh: its normal points in towards the body's middle (x = 0).
        side = Vector((-1 if wrist.x > 0 else 1, 0, 0))
        palm = (side - along * side.dot(along)).normalized()
        across = along.cross(palm).normalized()
        for k, i in enumerate(sel):
            dk = d[k]
            if dk <= knuckle:
                continue
            u = (dk - knuckle) / max(1e-4, reach - knuckle)
            w = weight[i]
            p = Vector(co[i]) - wrist
            # Close the spread: pull the sideways part in towards the hand's middle line.
            lat = p.dot(across)
            p -= across * lat * .33 * u * w
            # Curl about the knuckle line, towards the palm.
            pivot = along * knuckle
            q = Quaternion(across, -math.radians(38) * u * w)
            p = pivot + q @ (p - pivot)
            co[i] = np.array(wrist + p)
            moved += 1
    body.data.vertices.foreach_set('co', co.ravel())
    body.data.update()
    print('HANDS relaxed', moved, 'vertices', flush=True)


def held_arm(rig):
    """An `extra` for the carry: the right arm carries an unlit lamp by its bail. The upper
    arm hangs a little forward and out, the elbow bent about 25°, the hand turned in; a
    slow damped sway with the walk so it never reads as a held pose."""
    arm = rig.data
    rest = {n: arm.bones[n].matrix_local.to_quaternion() for n in ('upperarm01.R', 'lowerarm01.R', 'wrist.R')}
    down = Vector((0, 0, -1))
    dirs = {
        'upperarm01.R': Vector((-.13, -.05, -1)).normalized(),
        'lowerarm01.R': Vector((-.04, -.27, -.96)).normalized(),
        'wrist.R': Vector((-.02, -.16, -.99)).normalized(),
    }
    turns = {}
    for n, d in dirs.items():
        b = arm.bones[n]
        along = (Vector(b.tail_local) - Vector(b.head_local)).normalized()
        turns[n] = along.rotation_difference(d)
    del down

    def extra(name, frame, q):
        t = turns.get(name)
        if t is None:
            return q
        # The lamp's weight swings a little against the step (one walk cycle = 2.2 s).
        sway = Quaternion((1, 0, 0), math.radians(2.2) * math.sin(2 * math.pi * frame / (30 * 1.1)))
        held = t @ sway @ rest[name]
        # Keep a fifth of the performer's own swing in the shoulder, none below it.
        k = .2 if name == 'upperarm01.R' else 0
        return held.slerp(q, k)
    return extra


def combing(rig, period):
    """An `extra` over her standing performance (79_73): the long hair drawn forward over
    her left shoulder, her right hand drawing a comb down it at the chest, slowly (a stroke
    every `period` s, two to the clip's loop so it repeats without a hitch: down for 69% of
    it, the hand lifted back for the rest), her head tilted to the left into the stroke and
    dipping as the comb catches. The left arm hangs."""
    down_s = .69 * period
    up_s = period - down_s
    arm = rig.data
    rest = {b.name: b.matrix_local.to_quaternion() for b in arm.bones}
    along = {b.name: (Vector(b.tail_local) - Vector(b.head_local)).normalized() for b in arm.bones}

    def point(name, d):
        return along[name].rotation_difference(Vector(d).normalized()) @ rest[name]

    def ease(x):
        return x * x * (3 - 2 * x)

    def extra(name, frame, q):
        t = (frame / 30) % period
        down = ease(min(1, t / down_s)) if t < down_s else 1 - ease((t - down_s) / up_s)
        if name == 'upperarm01.R':
            return point(name, Vector((.25, -.42, -.86)).lerp(Vector((.2, -.36, -.91)), down))
        if name == 'lowerarm01.R':
            return point(name, Vector((.72, -.12, .68)).lerp(Vector((.86, -.2, -.46)), down))
        if name == 'wrist.R':
            return point(name, Vector((.62, -.2, .55)).lerp(Vector((.7, -.22, -.68)), down))
        if name in ('head', 'neck03'):
            # Tilted to her left (+x) and a little bowed; dipping as the comb catches.
            catch = math.sin(math.pi * min(1, t / down_s)) if t < down_s else 0
            tilt = Quaternion((0, -1, 0), math.radians(9 + 2 * catch))
            bow = Quaternion((1, 0, 0), -math.radians(4 + 2.5 * catch))
            return tilt @ bow @ q
        return q
    return extra


def build():
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    bpy.context.scene.render.fps = 30
    rig = bpy.data.objects['preay_rig']
    body = bpy.data.objects['preay_body']
    hips = rig.data.bones['upperleg01.L'].head_local.z
    if PROBE:
        probe(rig, hips)
        return
    mapping, no_clav, walking = mappings(rig)
    feet = ('foot.L', 'foot.R')
    for name in ('comb', 'grieve', 'carry'):
        if name in bpy.data.actions:
            bpy.data.actions.remove(bpy.data.actions[name])
    facts = {}

    def act(name, clip, mapping, extra=None):
        M.retarget(clip, rig, mapping, name, 'root', hips, travel=False, feet=feet, extra=extra)
        facts[name] = {'seconds': round(clip.count / clip.fps, 3)}
        print('CLIP', name, f'{clip.count / clip.fps:.2f}s', flush=True)

    # 79_84 itself raises both arms above her head, and the scan's dress tears into wings
    # (the dress and arms are one surface): her stand, combing at the chest, instead.
    comb = M.Clip('79_73', 1.0, 7.3)
    M.make_loop(M.clean_stand(comb), 5.2)
    body_only = {k: v for k, v in mapping.items() if not k.startswith(('clavicle', 'upperarm', 'lowerarm', 'wrist'))}
    hang = M.limp_arms(rig, {f'{b}.L': (Vector(rig.data.bones[f'{b}.L'].tail_local)
                                         - Vector(rig.data.bones[f'{b}.L'].head_local) + Vector((0, -.004, 0)))
                             for b in ('upperarm01', 'lowerarm01', 'wrist')})
    stroke = combing(rig, comb.count / comb.fps / 2)
    act('comb', comb, body_only, lambda n, f, q: stroke(n, f, hang(n, f, q)))
    # The game lifts the comb's sound with each stroke: when one starts, and how much is down.
    facts['comb']['stroke'] = round(comb.count / comb.fps / 2, 3)
    facts['comb']['down'] = .69

    grieve = M.clean_stand(M.Clip('79_71', *GRIEVE_SPAN))
    M.make_loop(grieve, GRIEVE_LOOP)
    act('grieve', grieve, walking)

    walk = M.Clip('104_02', .5, 5.0)
    M.make_loop(M.clean_walk(walk), 2.2)
    act('carry', walk, walking, held_arm(rig))

    if '--no-hands' not in sys.argv and not body.get('hands_relaxed'):
        relax_hands(body, rig)
        body['hands_relaxed'] = True

    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.location = (0, 0, 0)
        b.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.collections['preay'].all_objects if 'preay' in bpy.data.collections else bpy.data.objects:
        o.select_set(True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_skins=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=True, export_morph=False,
                              export_extras=False, export_cameras=False, export_lights=False)
    # The clip facts: keep the walk's and hurry's (build-preay.py wrote them), add these.
    text = FACTS.read_text().replace('// Written by tools/characters/build-preay.py:',
                                     '// Written by tools/characters/build-preay.py and add-preay-clips.py:')
    lines = [ln for ln in text.splitlines() if not any(ln.strip().startswith(f'{k}:') for k in facts)]
    end = len(lines) - 1 - lines[::-1].index('} as const;')
    for k, v in facts.items():
        lines.insert(end, f'  {k}: {{ ' + ', '.join(f'{a}: {json.dumps(b)}' for a, b in v.items()) + ' },')
        end += 1
    FACTS.write_text('\n'.join(lines) + '\n')
    print('FACTS', json.dumps(facts), flush=True)


# Span (seconds into the recording) and loop length, chosen from `--probe`.
GRIEVE_SPAN = (1.0, 8.4)
GRIEVE_LOOP = 6.0

build()
