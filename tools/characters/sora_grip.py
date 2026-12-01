"""Anatomical lamp grip authored in hand space, not a shared curl axis.
Align each phalanx separately so the fingers adduct and the thumb opposes them.
The open MakeHuman hand has splayed digits; flexion alone preserves that splay.
"""
import bpy
import math
from mathutils import Vector, Matrix


def lamp_grip(rig, ax, ay, az):
    """Natural tight fist/hook wrap around the thin 3 mm hurricane lantern bail wire.
    Wire centerline sits snugly in the palmar digital crease at y=0.052, z=0.015 (hand space),
    running along the X axis so all four curled fingers hook underneath and the thumb locks
    securely over the outer index/middle knuckles without clipping or splay.
    """
    wrist = rig.data.bones["wrist.L"].head_local
    origin = wrist + ay * 0.32
    scale = 0.108

    def local(v):
        d = v - origin
        return Vector((d.dot(ax) * scale, d.dot(ay) * scale, d.dot(az) * scale))

    def point(digit, part, direction):
        bone = rig.pose.bones[f"finger{digit}-{part}.L"]
        target = (ax * direction[0] + ay * direction[1] + az * direction[2]).normalized()
        bpy.context.view_layer.update()
        current = (bone.tail - bone.head).normalized()
        rotation = current.rotation_difference(target) @ bone.matrix.to_quaternion()
        bone.matrix = Matrix.LocRotScale(bone.head, rotation, bone.matrix.to_scale())
        bpy.context.view_layer.update()

    # Wrap all four fingers cleanly around a tight grip core at (cy=0.052, cz=0.015)
    # so the horizontal brass bail wire sits firmly inside the curled finger hook.
    for digit, inward, radius in [
        (2, -0.004, 0.0138),
        (3, -0.001, 0.0145),
        (4, 0.003, 0.0135),
        (5, 0.007, 0.0115),
    ]:
        bones = [rig.pose.bones[f"finger{digit}-{p}.L"] for p in range(1, 4)]
        base = local(bones[0].head)
        lengths = [(b.tail - b.head).length * scale for b in bones]
        cy = 0.052 + (digit - 3) * 0.0015
        cz = 0.0155
        dy, dz = cy - base.y, cz - base.z
        distance = math.hypot(dy, dz)
        along = (lengths[0] ** 2 - radius ** 2 + distance ** 2) / (2 * distance)
        height = math.sqrt(max(0, lengths[0] ** 2 - along ** 2))
        py = base.y + dy * along / distance + dz * height / distance
        pz = base.z + dz * along / distance - dy * height / distance
        angle = math.atan2(pz - cz, py - cy)
        targets = [Vector((base.x + inward, py, pz))]
        for length in lengths[1:]:
            angle += 2 * math.asin(min(0.98, length / (2 * radius)))
            targets.append(
                Vector(
                    (
                        base.x + inward * 1.15,
                        cy + radius * math.cos(angle),
                        cz + radius * math.sin(angle),
                    )
                )
            )
        for part, target in enumerate(targets, 1):
            direction = target - local(bones[part - 1].head)
            point(digit, part, direction)

    # Thumb opposes smoothly across the outside of the index & middle fingers,
    # locking the bail wire cleanly inside the fist without bending backward or clipping.
    point(1, 1, (0.12, 0.66, 0.74))
    point(1, 2, (-0.52, 0.72, 0.46))
    point(1, 3, (-0.84, 0.24, -0.49))


def phone_grip(rig, ax, ay, az):
    """Full-palm cylindrical power grip around the 25.4 mm Bakelite receiver barrel.
    Matches a natural closed fist hold: the barrel sits deep and flush in the oblique
    palmar crease (y = 0.0365 + tan(0.24)*x, z = 0.0175) with zero palm gap; all four
    adducted fingers wrap tightly side-by-side around the cylinder, and the thumb arches
    over the top-front of the barrel and locks cleanly across the index finger.
    """
    wrist = rig.data.bones["wrist.L"].head_local
    origin = wrist + ay * 0.32
    scale = 0.108

    def local(v):
        d = v - origin
        return Vector((d.dot(ax) * scale, d.dot(ay) * scale, d.dot(az) * scale))

    def point(digit, part, direction):
        bone = rig.pose.bones[f"finger{digit}-{part}.L"]
        target = (ax * direction[0] + ay * direction[1] + az * direction[2]).normalized()
        bpy.context.view_layer.update()
        current = (bone.tail - bone.head).normalized()
        rotation = current.rotation_difference(target) @ bone.matrix.to_quaternion()
        bone.matrix = Matrix.LocRotScale(bone.head, rotation, bone.matrix.to_scale())
        bpy.context.view_layer.update()

    # True 3D oblique cylinder axis seated deep against the palm surface (zero palm gap).
    tilt = 0.24
    u_axis = Vector((math.cos(tilt), math.sin(tilt), 0.0))  # along barrel toward ear cup
    v_axis = Vector((-math.sin(tilt), math.cos(tilt), 0.0))  # perpendicular in palm plane (up)
    w_axis = Vector((0.0, 0.0, 1.0))  # out of palm
    c0 = Vector((0.0, 0.0365, 0.0175))

    # Pack all four fingers tightly side-by-side along the barrel with realistic cylindrical wrap.
    for digit, s_target, radius in [
        (2, 0.0275, 0.0198),
        (3, 0.0095, 0.0204),
        (4, -0.0085, 0.0195),
        (5, -0.0245, 0.0174),
    ]:
        bones = [rig.pose.bones[f"finger{digit}-{p}.L"] for p in range(1, 4)]
        base = local(bones[0].head)
        lengths = [(b.tail - b.head).length * scale for b in bones]
        center = c0 + u_axis * s_target
        rel = base - center
        bv = rel.dot(v_axis)
        bw = rel.dot(w_axis)
        s_knuckle = (base - c0).dot(u_axis)
        ds1 = (s_target - s_knuckle) * 0.72
        l1_plane = math.sqrt(max(1e-6, lengths[0] ** 2 - ds1 ** 2))
        dv, dw = -bv, -bw
        dist = math.hypot(dv, dw)
        along = (l1_plane ** 2 - radius ** 2 + dist ** 2) / (2 * dist)
        height = math.sqrt(max(0.0, l1_plane ** 2 - along ** 2))
        pv = bv + dv * along / dist + dw * height / dist
        pw = bw + dw * along / dist - dv * height / dist
        angle = math.atan2(pw, pv)
        targets = [c0 + u_axis * (s_knuckle + ds1) + v_axis * pv + w_axis * pw]
        for idx, length in enumerate(lengths[1:]):
            r_eff = radius if idx == 0 else radius - 0.0014
            angle += 2 * math.asin(min(0.98, length / (2 * r_eff)))
            targets.append(
                c0
                + u_axis * s_target
                + v_axis * (r_eff * math.cos(angle))
                + w_axis * (r_eff * math.sin(angle))
            )
        for part, target in enumerate(targets, 1):
            direction = target - local(bones[part - 1].head)
            point(digit, part, direction)

    # Thumb wraps tightly around the radial/top-front of the barrel and locks cleanly across
    # the index finger's middle phalanx (no floating gap, smooth natural arch).
    thumb_targets = [
        Vector((0.043, 0.017, 0.014)),
        Vector((0.036, 0.041, 0.036)),
        Vector((0.011, 0.034, 0.042)),
    ]
    for part, target in enumerate(thumb_targets, 1):
        bone = rig.pose.bones[f"finger1-{part}.L"]
        direction = target - local(bone.head)
        point(1, part, direction)
