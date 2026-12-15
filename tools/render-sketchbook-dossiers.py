"""
Renders three high-detail 1932 still-life plates (`emblem_sok`, `emblem_palok`, `emblem_pich`)
on a clean white paper studio with Blender Cycles + Freestyle ink contours, ready to be finished
into matching sepia ink-and-wash sketchbook plates by `tools/process-sketchbook-art.mjs`.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = "/Users/bondeth/.gemini/antigravity/brain/a3997823-6726-4a75-82c7-07596879f2d1/scratch/sketchbook_raw"
os.makedirs(OUT_DIR, exist_ok=True)
REPO = "/Users/bondeth/Projects/The-Ghost-Debt"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 6
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.05

    # Separate collection for objects that receive sepia fountain-pen Freestyle ink outlines
    ink_coll = bpy.data.collections.new("InkSubject")
    scene.collection.children.link(ink_coll)

    scene.render.use_freestyle = True
    vl = scene.view_layers[0]
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.crease_angle = math.radians(126)
    ls = fs.linesets.new("SepiaInk")
    ls.select_by_collection = True
    ls.collection = ink_coll
    ls.collection_negation = "INCLUSIVE"
    ls.select_silhouette = True
    ls.select_border = False
    ls.select_crease = True
    ls.select_external_contour = True
    st = ls.linestyle
    st.color = (0.10, 0.068, 0.04)
    st.alpha = 0.90
    st.thickness = 1.55
    st.caps = "ROUND"
    tmod = st.thickness_modifiers.new("NibVar", "NOISE")
    tmod.amplitude = 0.65
    tmod.period = 38.0

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.98, 0.94, 0.86, 1.0)
        bg.inputs[1].default_value = 0.88

    def add_area(name, loc, rot_deg, energy, size, color):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    add_area("Key", (-2.4, -2.6, 3.2), (42, 0, -40), 130, 2.2, (1.0, 0.92, 0.80))
    add_area("Fill", (2.6, -1.8, 1.9), (58, 0, 52), 48, 2.6, (0.86, 0.91, 1.0))
    add_area("Rim", (0.8, 2.8, 2.5), (-48, 0, 165), 72, 1.8, (1.0, 0.86, 0.70))
    return scene, ink_coll


def add_camera(scene, loc, target, lens=65):
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj


def make_mat(name, base_color, metallic=0.0, roughness=0.5, bump_scale=24.0, bump_str=0.06, emission=None, img_path=None, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if img_path and os.path.exists(img_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(img_path)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    elif bump_str > 0:
        coord = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 7.0
        noise.inputs["Roughness"].default_value = 0.68
        nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (
            max(0.0, base_color[0] * 0.68),
            max(0.0, base_color[1] * 0.65),
            max(0.0, base_color[2] * 0.62),
            1.0,
        )
        ramp.color_ramp.elements[1].color = (
            min(1.0, base_color[0] * 1.14),
            min(1.0, base_color[1] * 1.12),
            min(1.0, base_color[2] * 1.06),
            1.0,
        )
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_str
        bump.inputs["Distance"].default_value = 0.015
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission[0], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    return mat


def link_mesh(coll, name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = rot
    if mat:
        ob.data.materials.append(mat)
    coll.objects.link(ob)
    return ob


def move_to(ob, coll):
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    coll.objects.link(ob)
    return ob


def lathe_bm(profile, segs=48):
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            v = bm.verts.new((0, 0, z))
            rings.append([v] * segs)
        else:
            ring = []
            for i in range(segs):
                a = (i / segs) * math.tau
                ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
            rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            verts = []
            for v in (r0[k], r0[kn], r1[kn], r1[k]):
                if v not in verts:
                    verts.append(v)
            if len(verts) >= 3:
                try:
                    bm.faces.new(verts)
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def add_shadow_catcher(scene, z=0.0):
    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, z))
    plane = bpy.context.active_object
    plane.is_shadow_catcher = True
    return plane


# ------------------------------------------------------------------ 1. Uncle Sok: Pocket Watch (20:12) & Ornate Brass Key (full framed!)
def render_sok():
    scene, ink = reset_scene()
    add_shadow_catcher(scene, 0.0)

    brass = make_mat("AntiqueBrass", (0.58, 0.44, 0.20), metallic=0.82, roughness=0.34, bump_scale=35, bump_str=0.05)
    brass_dark = make_mat("DarkBrass", (0.34, 0.25, 0.12), metallic=0.84, roughness=0.45, bump_scale=40, bump_str=0.07)
    blued = make_mat("BluedSteel", (0.09, 0.11, 0.16), metallic=0.75, roughness=0.28, bump_str=0.0)
    crimson = make_mat("CrimsonHand", (0.52, 0.10, 0.07), metallic=0.22, roughness=0.40, bump_str=0.0)
    dial_tex = os.path.join(REPO, "public/assets/ep1/village-brands/hall_clock_dial_bc.webp")
    dial_mat = make_mat("ClockDial", (0.86, 0.78, 0.62), metallic=0.0, roughness=0.62, bump_str=0.02, img_path=dial_tex)

    w_loc = (-0.34, -0.06, 0.0)
    case_prof = [
        (0.0, 0.0), (0.36, 0.0), (0.44, 0.025), (0.48, 0.075),
        (0.495, 0.125), (0.475, 0.165), (0.435, 0.185), (0.405, 0.185),
        (0.395, 0.155), (0.0, 0.155),
    ]
    link_mesh(ink, "WatchCase", lathe_bm(case_prof, 64), brass, loc=w_loc)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    segs = 64
    center = bm.verts.new((0, 0, 0.158))
    ring = [bm.verts.new((math.cos(i / segs * math.tau) * 0.398, math.sin(i / segs * math.tau) * 0.398, 0.158)) for i in range(segs)]
    for i in range(segs):
        f = bm.faces.new((center, ring[i], ring[(i + 1) % segs]))
        for loop in f.loops:
            vx, vy, _ = loop.vert.co
            loop[uv].uv = (0.5 + vx / 0.80, 0.5 + vy / 0.80)
    link_mesh(ink, "WatchDial", bm, dial_mat, loc=w_loc, smooth=False)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.435, minor_radius=0.028, major_segments=64, minor_segments=16, location=(w_loc[0], w_loc[1], 0.182))
    bezel = move_to(bpy.context.active_object, ink)
    bezel.data.materials.append(brass)
    bpy.ops.object.shade_smooth()

    # Crown + bow ring
    bpy.ops.mesh.primitive_cylinder_add(radius=0.042, depth=0.14, location=(w_loc[0], w_loc[1] + 0.52, 0.10), rotation=(math.radians(90), 0, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(brass)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.068, depth=0.055, vertices=24, location=(w_loc[0], w_loc[1] + 0.61, 0.10), rotation=(math.radians(90), 0, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(brass_dark)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.135, minor_radius=0.017, major_segments=40, minor_segments=14, location=(w_loc[0], w_loc[1] + 0.66, 0.105), rotation=(math.radians(14), 0, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(brass)
    bpy.ops.object.shade_smooth()

    def add_hand(name, angle_deg, length, width, z, mat):
        rad = math.radians(-angle_deg)
        bm_h = bmesh.new()
        pts = [
            (-width * 0.8, -0.05, 0), (width * 0.8, -0.05, 0),
            (width * 0.45, length * 0.72, 0), (0, length, 0), (-width * 0.45, length * 0.72, 0),
        ]
        vs = [bm_h.verts.new(p) for p in pts]
        bm_h.faces.new(vs)
        bmesh.ops.extrude_face_region(bm_h, geom=bm_h.faces[:])
        for v in bm_h.verts[5:]:
            v.co.z = 0.010
        bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
        link_mesh(ink, name, bm_h, mat, loc=(w_loc[0], w_loc[1], z), rot=(0, 0, rad), smooth=False)

    add_hand("HourHand", 246, 0.235, 0.022, 0.166, crimson)
    add_hand("MinHand", 72, 0.345, 0.014, 0.175, blued)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.028, depth=0.028, location=(w_loc[0], w_loc[1], 0.174))
    move_to(bpy.context.active_object, ink).data.materials.append(brass_dark)

    # Ornate antique brass skeleton key placed cleanly beside the watch so bow + full bit are inside frame
    k_parent = bpy.data.objects.new("KeyRoot", None)
    k_parent.location = (0.48, 0.04, 0.042)
    k_parent.rotation_euler = (0, 0, math.radians(-24))
    scene.collection.objects.link(k_parent)

    def link_k(ob, mat):
        move_to(ob, ink)
        ob.parent = k_parent
        ob.data.materials.append(mat)
        bpy.ops.object.shade_smooth()

    for bx, by, br in [(0, 0.38, 0.115), (-0.08, 0.32, 0.075), (0.08, 0.32, 0.075)]:
        bpy.ops.mesh.primitive_torus_add(major_radius=br, minor_radius=0.022, major_segments=32, minor_segments=14, location=(bx, by, 0))
        link_k(bpy.context.active_object, brass_dark)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.026, depth=0.76, location=(0, -0.08, 0), rotation=(math.radians(90), 0, 0))
    link_k(bpy.context.active_object, brass)
    for cy, cr in [(0.21, 0.042), (0.16, 0.034), (-0.28, 0.036), (-0.46, 0.034)]:
        bpy.ops.mesh.primitive_torus_add(major_radius=cr, minor_radius=0.013, location=(0, cy, 0), rotation=(math.radians(90), 0, 0))
        link_k(bpy.context.active_object, brass_dark)
    for ty, tl, tw in [(-0.35, 0.15, 0.032), (-0.405, 0.11, 0.026), (-0.445, 0.16, 0.030)]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(tl * 0.5 + 0.01, ty, 0), scale=(tl, tw, 0.020))
        link_k(bpy.context.active_object, brass_dark)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.135, -0.40, 0), scale=(0.026, 0.11, 0.020))
    link_k(bpy.context.active_object, brass_dark)

    # Pulled back so the ENTIRE watch (including bow ring) and ENTIRE key (bow + teeth) sit with generous margins
    add_camera(scene, (0.10, -2.05, 2.35), (0.06, 0.08, 0.06), lens=62)
    scene.render.filepath = os.path.join(OUT_DIR, "emblem_sok.png")
    bpy.ops.render.render(write_still=True)


# ------------------------------------------------------------------ 2. Pa Lok: Traditional Khmer Wooden Sampan Boat & Oar
def render_palok():
    scene, ink = reset_scene()
    add_shadow_catcher(scene, 0.0)

    teak = make_mat("AgedTeak", (0.34, 0.22, 0.12), metallic=0.0, roughness=0.72, bump_scale=30, bump_str=0.10)
    teak_dark = make_mat("DarkTeak", (0.20, 0.13, 0.075), metallic=0.0, roughness=0.80, bump_scale=36, bump_str=0.11)
    oar_wood = make_mat("OarWood", (0.50, 0.36, 0.20), metallic=0.0, roughness=0.62, bump_scale=28, bump_str=0.07)
    # Soft slate-sepia water reflection strips (NO Freestyle border!)
    ripple_mat = make_mat("RippleInk", (0.34, 0.42, 0.46), metallic=0.02, roughness=0.25, bump_str=0.0, alpha=0.55)

    # Graceful slender Cambodian sampan (`touk`): clean double-ended upturned bow & stern
    bm = bmesh.new()
    nu, nv = 40, 14
    grid = []
    for iu in range(nu + 1):
        u = iu / nu
        t = u * 2 - 1  # -1..1
        x = t * 1.12
        beam = 0.30 * max(0.0, 1 - t * t) ** 0.78
        rocker = 0.26 * (t ** 4) + 0.05 * (t ** 2)
        sheer = 0.20 + 0.16 * (t ** 2) + 0.12 * (t ** 4)
        row = []
        for iv in range(nv + 1):
            v = iv / nv
            s = v * 2 - 1
            y = s * beam * (0.64 + 0.36 * abs(s))
            z = rocker + sheer * (abs(s) ** 1.55)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iu in range(nu):
        for iv in range(nv):
            bm.faces.new((grid[iu][iv], grid[iu + 1][iv], grid[iu + 1][iv + 1], grid[iu][iv + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    hull = link_mesh(ink, "SampanHull", bm, teak, loc=(0, 0, 0.02), rot=(0, 0, math.radians(-14)))
    hull.modifiers.new("Solid", "SOLIDIFY").thickness = 0.022

    # Fitted interior wooden cross-thwarts (strictly inside hull width so ZERO poke-through!)
    for tx in [-0.46, 0.0, 0.44]:
        t = tx / 1.12
        bw = 2.0 * 0.285 * (1 - t * t) ** 0.78 * 0.88
        tz = 0.26 * (t ** 4) + 0.05 * (t ** 2) + 0.17
        bpy.ops.mesh.primitive_cube_add(size=1, location=(tx, 0, tz), scale=(0.12, bw, 0.022))
        th = move_to(bpy.context.active_object, ink)
        th.parent = hull
        th.data.materials.append(teak_dark)

    # Interior floor slat boards resting cleanly on the bottom
    for sy in [-0.075, 0.0, 0.075]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, sy, 0.068), scale=(1.12, 0.058, 0.014))
        sl = move_to(bpy.context.active_object, ink)
        sl.parent = hull
        sl.data.materials.append(teak_dark)

    # Long wooden Khmer paddle resting diagonally across the gunwales (blade cleanly visible!)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.017, depth=1.28, location=(0.06, 0.02, 0.30), rotation=(math.radians(80), math.radians(5), math.radians(-32)))
    sh = move_to(bpy.context.active_object, ink)
    sh.data.materials.append(oar_wood)
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.56, -0.30, 0.22), rotation=(math.radians(10), math.radians(-8), math.radians(-32)), scale=(0.38, 0.115, 0.014))
    bl = move_to(bpy.context.active_object, ink)
    bl.data.materials.append(oar_wood)
    bev = bl.modifiers.new("Bev", "BEVEL")
    bev.width = 0.024
    bev.segments = 3

    # Delicate hand-inked elliptical water ripple strokes around the hull (placed in scene root, NOT ink_coll!)
    for rx, ry, thick, z0 in [(1.28, 0.44, 0.008, 0.03), (1.46, 0.56, 0.006, 0.025), (1.66, 0.68, 0.0045, 0.02)]:
        bm_r = bmesh.new()
        segs = 64
        for i in range(segs):
            a0 = (i / segs) * math.tau
            a1 = ((i + 0.72) / segs) * math.tau
            if i % 5 == 0:
                continue  # broken organic ink strokes!
            p0 = (math.cos(a0) * rx, math.sin(a0) * ry, z0)
            p1 = (math.cos(a1) * rx, math.sin(a1) * ry, z0)
            p2 = (math.cos(a1) * (rx + thick * 2.2), math.sin(a1) * (ry + thick * 2.2), z0)
            p3 = (math.cos(a0) * (rx + thick * 2.2), math.sin(a0) * (ry + thick * 2.2), z0)
            bm_r.faces.new([bm_r.verts.new(p) for p in (p0, p1, p2, p3)])
        link_mesh(scene.collection, f"Ripple_{rx:.2f}", bm_r, ripple_mat, rot=(0, 0, math.radians(-14)), smooth=False)

    # Pulled back so both upturned prows + paddle + broken water ripples fit cleanly with margins
    add_camera(scene, (0.20, -3.25, 1.55), (0.04, 0.0, 0.14), lens=58)
    scene.render.filepath = os.path.join(OUT_DIR, "emblem_palok.png")
    bpy.ops.render.render(write_still=True)


# ------------------------------------------------------------------ 3. Pich: Floating Beeswax Candle on Lotus Leaf & Ripples
def render_pich():
    scene, ink = reset_scene()
    add_shadow_catcher(scene, 0.0)

    wax = make_mat("Beeswax", (0.76, 0.56, 0.24), metallic=0.0, roughness=0.44, bump_scale=22, bump_str=0.06)
    wick_mat = make_mat("Wick", (0.09, 0.07, 0.05), metallic=0.0, roughness=0.92, bump_str=0.0)
    # Rich vermilion-amber candle flame (stays vivid orange-gold on cream sketchbook paper!)
    flame_outer = make_mat("FlameOuter", (0.92, 0.34, 0.06), metallic=0.0, roughness=0.25, bump_str=0.0, emission=((0.95, 0.36, 0.06), 1.6))
    flame_core = make_mat("FlameCore", (1.0, 0.72, 0.18), metallic=0.0, roughness=0.15, bump_str=0.0, emission=((1.0, 0.74, 0.18), 2.4))
    leaf_mat = make_mat("LotusLeaf", (0.28, 0.40, 0.21), metallic=0.0, roughness=0.58, bump_scale=20, bump_str=0.09)
    ripple_mat = make_mat("WaterRings", (0.24, 0.36, 0.44), metallic=0.02, roughness=0.28, bump_str=0.0, alpha=0.62)

    # Organic ruffled lotus leaf pad floating on water with curled lobes
    bm_l = bmesh.new()
    rings, segs = 14, 56
    c = bm_l.verts.new((0, 0, 0.042))
    l_rings = []
    for ir in range(1, rings + 1):
        rr = ir / rings
        ring = []
        for k in range(segs):
            a = k / segs * math.tau
            rad = 0.46 * rr * (1.0 + 0.08 * math.sin(a * 7 + 0.4) - 0.15 * math.exp(-((a - 0.85) / 0.22) ** 2))
            curl = 0.052 * (rr ** 2.3) + 0.024 * (rr ** 1.7) * math.sin(a * 8)
            ring.append(bm_l.verts.new((math.cos(a) * rad, math.sin(a) * rad, 0.042 + curl)))
        l_rings.append(ring)
    for k in range(segs):
        bm_l.faces.new((c, l_rings[0][k], l_rings[0][(k + 1) % segs]))
    for ir in range(rings - 1):
        for k in range(segs):
            kn = (k + 1) % segs
            bm_l.faces.new((l_rings[ir][k], l_rings[ir + 1][k], l_rings[ir + 1][kn], l_rings[ir][kn]))
    bmesh.ops.recalc_face_normals(bm_l, faces=bm_l.faces)
    leaf = link_mesh(ink, "LotusLeaf", bm_l, leaf_mat)
    leaf.modifiers.new("Solid", "SOLIDIFY").thickness = 0.012

    # Hand-dipped melting beeswax candle with organic wax puddle & sculpted drips
    c_prof = [
        (0.0, 0.052), (0.145, 0.052), (0.155, 0.068), (0.125, 0.088),
        (0.102, 0.115), (0.095, 0.24), (0.089, 0.40), (0.084, 0.54),
        (0.070, 0.56), (0.046, 0.52), (0.0, 0.515),
    ]
    link_mesh(ink, "BeeswaxCandle", lathe_bm(c_prof, 44), wax)

    for ang, dh in [(0.3, 0.22), (1.7, 0.34), (3.1, 0.18), (4.5, 0.28), (5.4, 0.14)]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.014, depth=dh, location=(math.cos(ang) * 0.086, math.sin(ang) * 0.086, 0.53 - dh * 0.5))
        d = move_to(bpy.context.active_object, ink)
        d.data.materials.append(wax)
        bpy.ops.object.shade_smooth()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.019, location=(math.cos(ang) * 0.088, math.sin(ang) * 0.088, 0.53 - dh))
        b = move_to(bpy.context.active_object, ink)
        b.data.materials.append(wax)
        bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_cylinder_add(radius=0.008, depth=0.065, location=(0, 0, 0.55), rotation=(0.12, -0.08, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(wick_mat)

    # Outer deep amber-vermilion flame + inner golden core (clearly visible against cream rag paper!)
    f_prof = [
        (0.0, 0.57), (0.042, 0.60), (0.058, 0.67), (0.044, 0.76),
        (0.022, 0.84), (0.007, 0.89), (0.0, 0.915),
    ]
    link_mesh(ink, "CandleFlameOuter", lathe_bm(f_prof, 32), flame_outer)
    fc_prof = [
        (0.0, 0.585), (0.024, 0.61), (0.032, 0.66), (0.020, 0.72), (0.0, 0.76),
    ]
    link_mesh(scene.collection, "CandleFlameCore", lathe_bm(fc_prof, 24), flame_core)

    # Delicate hand-inked concentric broken water ripple rings (zero solid gray circle!)
    for r_ring, w_ring, skip_mod in [(0.58, 0.012, 7), (0.74, 0.010, 5), (0.92, 0.008, 4), (1.10, 0.006, 3)]:
        bm_w = bmesh.new()
        segs = 72
        for i in range(segs):
            if i % skip_mod == 0:
                continue
            a0 = (i / segs) * math.tau
            a1 = ((i + 0.78) / segs) * math.tau
            p0 = (math.cos(a0) * r_ring, math.sin(a0) * r_ring, 0.02)
            p1 = (math.cos(a1) * r_ring, math.sin(a1) * r_ring, 0.02)
            p2 = (math.cos(a1) * (r_ring + w_ring), math.sin(a1) * (r_ring + w_ring), 0.02)
            p3 = (math.cos(a0) * (r_ring + w_ring), math.sin(a0) * (r_ring + w_ring), 0.02)
            bm_w.faces.new([bm_w.verts.new(p) for p in (p0, p1, p2, p3)])
        link_mesh(scene.collection, f"WaterRing_{r_ring:.2f}", bm_w, ripple_mat, smooth=False)

    pt = bpy.data.lights.new("FlameGlow", type="POINT")
    pt.energy = 10
    pt.color = (1.0, 0.56, 0.16)
    pto = bpy.data.objects.new("FlameGlow", pt)
    pto.location = (0, 0, 0.70)
    scene.collection.objects.link(pto)

    add_camera(scene, (0.0, -2.55, 1.35), (0.0, 0.0, 0.34), lens=60)
    scene.render.filepath = os.path.join(OUT_DIR, "emblem_pich.png")
    bpy.ops.render.render(write_still=True)


def render_well_memorial():
    scene, ink = reset_scene()
    clay_mat = make_mat("ClayBowl", (0.48, 0.25, 0.14), metallic=0.0, roughness=0.72, bump_scale=28, bump_str=0.14)
    ash_mat = make_mat("Ash", (0.42, 0.39, 0.35), metallic=0.0, roughness=0.92, bump_scale=50, bump_str=0.14)
    wood_mat = make_mat("TeakComb", (0.26, 0.15, 0.08), metallic=0.0, roughness=0.46, bump_scale=36, bump_str=0.12)
    silk_mat = make_mat("IvorySilk", (0.82, 0.77, 0.65), metallic=0.0, roughness=0.68, bump_scale=42, bump_str=0.08)
    sash_stain = make_mat("SilkHem", (0.48, 0.34, 0.26), metallic=0.0, roughness=0.75, bump_scale=30, bump_str=0.08)
    silver_mat = make_mat("AntiqueSilver", (0.68, 0.66, 0.62), metallic=0.82, roughness=0.34, bump_scale=30, bump_str=0.06)
    red_stem = make_mat("RedStem", (0.62, 0.14, 0.10), metallic=0.0, roughness=0.58)
    incense_mat = make_mat("IncenseBody", (0.36, 0.27, 0.18), metallic=0.0, roughness=0.82)
    leaf_mat = make_mat("LeafPad", (0.28, 0.42, 0.20), metallic=0.0, roughness=0.58, bump_scale=20, bump_str=0.10)
    smoke_mat = make_mat("SmokeInk", (0.26, 0.21, 0.16), metallic=0.0, roughness=0.9)
    ember_mat = bpy.data.materials.new("EmberGlow")
    ember_mat.use_nodes = True
    ent = ember_mat.node_tree
    ent.nodes.clear()
    out = ent.nodes.new("ShaderNodeOutputMaterial")
    em = ent.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.34, 0.06, 1.0)
    em.inputs["Strength"].default_value = 3.2
    ent.links.new(em.outputs["Emission"], out.inputs["Surface"])

    # 1. Natural oval tapered banana-leaf pad with midrib & organic undulating margins (no box corners!)
    bm_l = bmesh.new()
    nx, ny = 32, 22
    grid = []
    for j in range(ny + 1):
        row = []
        v = j / ny
        for i in range(nx + 1):
            u = i / nx
            # Oval leaf envelope tapering gently at stem (u=0) and tip (u=1)
            lx = (u - 0.5) * 1.68
            half_w = 0.50 * math.sin(u * math.pi) ** 0.72 * (1.0 + 0.06 * math.sin(u * 13.0))
            ly = (v - 0.5) * 2.0 * half_w
            cross = abs(v - 0.5) * 2.0
            # Central midrib valley + upward cupped edges + gentle leaf ripples
            lz = 0.014 + 0.026 * (cross ** 1.6) + 0.009 * math.sin(u * 18.0 + cross * 4.0) * cross
            row.append(bm_l.verts.new((lx, ly, lz)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            bm_l.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bmesh.ops.solidify(bm_l, geom=bm_l.faces[:], thickness=0.010)
    leaf_obj = link_mesh(ink, "BananaLeafMat", bm_l, leaf_mat)
    leaf_obj.rotation_euler = (0, 0, -0.07)

    # 2. Organically draped & folded raw-ivory Khmer silk sash on the left (curved cloth wave, zero boxy tiles!)
    bm_s = bmesh.new()
    su_n, sv_n = 36, 16
    sgrid = []
    for j in range(sv_n + 1):
        row = []
        v = j / sv_n
        for i in range(su_n + 1):
            u = i / su_n
            # S-folded soft silk ribbon curling over itself with draped tail
            ang = u * math.pi * 2.15
            sx = -0.52 + 0.24 * math.sin(ang) + (v - 0.5) * 0.08
            sy = -0.22 + 0.44 * u + (v - 0.5) * 0.28 * (0.85 + 0.15 * math.cos(u * 7.0))
            fold_wave = 0.048 * math.sin(u * math.pi * 3.0) ** 2 + 0.016 * math.sin(v * math.pi * 4.0 + u * 6.0)
            sz = 0.042 + 0.075 * math.sin(u * math.pi) ** 0.8 + fold_wave
            row.append(bm_s.verts.new((sx, sy, sz)))
        sgrid.append(row)
    for j in range(sv_n):
        for i in range(su_n):
            bm_s.faces.new((sgrid[j][i], sgrid[j][i + 1], sgrid[j + 1][i + 1], sgrid[j + 1][i]))
    bmesh.ops.solidify(bm_s, geom=bm_s.faces[:], thickness=0.012)
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces[:])
    sash_obj = link_mesh(ink, "DrapedSilkSash", bm_s, silk_mat)
    sash_obj.rotation_euler = (0, 0, 0.12)

    # 3. Hand-thrown terracotta clay offering bowl with ash and ONE lone smoking incense stick
    bowl_prof = [
        (0.0, 0.02), (0.14, 0.02), (0.18, 0.05), (0.25, 0.14), (0.27, 0.24),
        (0.24, 0.27), (0.21, 0.26), (0.20, 0.22), (0.15, 0.10), (0.0, 0.08),
    ]
    bowl_obj = link_mesh(ink, "ClayBowl", lathe_bm(bowl_prof, 40), clay_mat)
    bowl_obj.location = (0.02, 0.08, 0.02)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.20, location=(0.02, 0.08, 0.22))
    ash = bpy.context.active_object
    ash.scale = (1.0, 1.0, 0.24)
    move_to(ash, scene.collection).data.materials.append(ash_mat)

    # One single red-stemmed joss stick
    bpy.ops.mesh.primitive_cylinder_add(radius=0.011, depth=0.22, location=(0.02, 0.08, 0.33), rotation=(0.04, 0.05, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(red_stem)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.013, depth=0.40, location=(0.038, 0.068, 0.62), rotation=(0.04, 0.05, 0))
    move_to(bpy.context.active_object, ink).data.materials.append(incense_mat)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.018, location=(0.048, 0.06, 0.82))
    move_to(bpy.context.active_object, scene.collection).data.materials.append(ember_mat)

    # Delicate hand-inked wisp of incense smoke rising cleanly inside frame
    pts = []
    for k in range(28):
        t = k / 27.0
        sx = 0.05 + 0.13 * math.sin(t * 4.8) * t + 0.03 * t
        sy = 0.06 + 0.04 * math.cos(t * 3.1) * t
        sz = 0.84 + t * 0.40
        pts.append((sx, sy, sz))
    curve_data = bpy.data.curves.new("SmokeCurve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.008
    curve_data.bevel_resolution = 4
    spl = curve_data.splines.new("POLY")
    spl.points.add(len(pts) - 1)
    for k, p in enumerate(pts):
        spl.points[k].co = (p[0], p[1], p[2], 1.0)
        spl.points[k].radius = 0.55 + 0.9 * math.sin((k / 27.0) * math.pi)
    smoke_obj = bpy.data.objects.new("SmokeWisp", curve_data)
    scene.collection.objects.link(smoke_obj)
    smoke_obj.data.materials.append(smoke_mat)

    # 4. Carved wooden Khmer hair comb resting in foreground-right (clean manifold spine)
    comb_root = bpy.data.objects.new("CombRoot", None)
    scene.collection.objects.link(comb_root)
    comb_root.location = (0.36, -0.22, 0.075)
    comb_root.rotation_euler = (0.12, -0.04, -0.44)

    bm_sp = bmesh.new()
    segs = 20
    rings = []
    for i in range(segs + 1):
        u = (i / segs) * 2.0 - 1.0
        x = u * 0.30
        y_top = 0.065 + 0.055 * (1.0 - u * u)
        y_bot = 0.014
        rings.append([
            bm_sp.verts.new((x, y_bot, -0.015)),
            bm_sp.verts.new((x, y_top, -0.011)),
            bm_sp.verts.new((x, y_top, 0.011)),
            bm_sp.verts.new((x, y_bot, 0.015)),
        ])
    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            bm_sp.faces.new((r0[k], r1[k], r1[(k + 1) % 4], r0[(k + 1) % 4]))
    bm_sp.faces.new(rings[0][::-1])
    bm_sp.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_sp, faces=bm_sp.faces[:])
    sp_obj = link_mesh(ink, "CombSpine", bm_sp, wood_mat)
    sp_obj.parent = comb_root

    for t_i in range(15):
        tx = -0.25 + (t_i / 14.0) * 0.50
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(tx, -0.068, 0.0))
        tooth = bpy.context.active_object
        tooth.scale = (0.013, 0.16, 0.015)
        bpy.ops.object.transform_apply(scale=True)
        tooth.parent = comb_root
        move_to(tooth, ink).data.materials.append(wood_mat)

    # 5. Slender antique chased-silver lotus hairpin beside the comb
    pin_root = bpy.data.objects.new("PinRoot", None)
    scene.collection.objects.link(pin_root)
    pin_root.location = (0.48, 0.10, 0.068)
    pin_root.rotation_euler = (0.04, 0.06, 0.68)

    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.013, radius2=0.003, depth=0.58, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
    shaft = bpy.context.active_object
    shaft.parent = pin_root
    move_to(shaft, ink).data.materials.append(silver_mat)

    bud_prof = [(0.0, 0.0), (0.030, 0.014), (0.045, 0.046), (0.034, 0.095), (0.014, 0.13), (0.0, 0.155)]
    bud = link_mesh(ink, "HairpinLotusBud", lathe_bm(bud_prof, 24), silver_mat)
    bud.parent = pin_root
    bud.location = (0, 0.29, 0)
    bud.rotation_euler = (-math.pi / 2, 0, 0)

    add_camera(scene, (0.02, -3.05, 1.92), (0.0, 0.02, 0.38), lens=54)
    scene.render.filepath = os.path.join(OUT_DIR, "well_memorial.png")
    bpy.ops.render.render(write_still=True)


only = os.environ.get("ONLY", "")
if only == "well_memorial":
    render_well_memorial()
    print("WELL MEMORIAL PLATE RENDERED!")
else:
    render_sok()
    render_palok()
    render_pich()
    render_well_memorial()
    print("ALL 4 BLENDER PLATES RENDERED!")
