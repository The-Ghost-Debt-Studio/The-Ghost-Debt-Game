"""Fast building for the Episode 3 area builders (November 2026).

The kit refreshes the whole scene after every part it makes, so a part's world matrix
is current for its UVs. Over thousands of parts that dominates a build. `patch()` makes
the kit use each part's own transform instead (every part is built unparented) and
skips those refreshes; joins bake each part's transform first.
"""
import bpy


class _ViewLayer:
    def update(self):
        pass

    def __getattr__(self, k):
        return getattr(bpy.context.view_layer, k)


class _Context:
    view_layer = _ViewLayer()

    def __getattr__(self, k):
        return getattr(bpy.context, k)


class _Bpy:
    """bpy, except that scene refreshes requested by the kit do nothing."""
    context = _Context()

    def __getattr__(self, k):
        return getattr(bpy, k)


def _mw(obj):
    return obj.matrix_basis if obj.parent is None else obj.matrix_world


def patch():
    import building
    import colonial_parts
    import compound
    import khmer
    import kit
    fast = _Bpy()
    for mod in (kit, colonial_parts, building, compound):
        mod.bpy = fast

    def world_uvs(obj):
        mesh = obj.data
        tile = mesh.materials[0].get("tile", 1.0) if mesh.materials else 1.0
        uv = mesh.uv_layers.new(name="UVMap")
        mw = _mw(obj)
        co = [mw @ v.co for v in mesh.vertices]
        for poly in mesh.polygons:
            n = poly.normal
            axis = max(range(3), key=lambda i: abs(n[i]))
            ua, va = [(1, 2), (0, 2), (0, 1)][axis]
            cs = [co[mesh.loops[i].vertex_index] for i in poly.loop_indices]
            if tile == 0.0:
                us, vs = [c[ua] for c in cs], [c[va] for c in cs]
                for li, c in zip(poly.loop_indices, cs):
                    uv.data[li].uv = ((c[ua] - min(us)) / (max(us) - min(us) or 1), (c[va] - min(vs)) / (max(vs) - min(vs) or 1))
            else:
                for li, c in zip(poly.loop_indices, cs):
                    uv.data[li].uv = (c[ua] / tile, c[va] / tile)
    kit.world_uvs = world_uvs

    def _uv_box(obj, mat, tile, u_axis, v_axis, v_offset=0.0, u_offset=0.0):
        mesh = obj.data
        uv = mesh.uv_layers.new(name="UVMap") if not mesh.uv_layers else mesh.uv_layers[0]
        mw = _mw(obj)
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                c = mw @ mesh.vertices[mesh.loops[li].vertex_index].co
                uv.data[li].uv = ((c[u_axis] + u_offset) / tile, (c[v_axis] + v_offset) / tile)
    colonial_parts._uv_box = _uv_box
    building._uv_box = _uv_box

    def _pivot_at_origin(obj):
        obj.data.transform(obj.matrix_basis)
        obj.matrix_basis.identity()
        obj.location = (0, 0, 0)
        obj.rotation_euler = (0, 0, 0)
        obj.scale = (1, 1, 1)
        return obj
    colonial_parts._pivot_at_origin = _pivot_at_origin

    def _grain_up(obj, tile):
        mesh = obj.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        uv = mesh.uv_layers[0]
        mw = _mw(obj)
        for poly in mesh.polygons:
            n = poly.normal
            for li in poly.loop_indices:
                c = mw @ mesh.vertices[mesh.loops[li].vertex_index].co
                if abs(n.z) > 0.7:
                    uv.data[li].uv = (c.x / tile, c.y / tile)
                elif abs(n.x) >= abs(n.y):
                    uv.data[li].uv = (c.z / tile, c.y / tile)
                else:
                    uv.data[li].uv = (c.z / tile, c.x / tile)
    colonial_parts._grain_up = _grain_up
    building._grain_up = _grain_up
    compound._grain_up = _grain_up

    def _set_uvs(obj, along_x, floor, tile_u, tile_v, du=0.0):
        mesh = obj.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        uv = mesh.uv_layers[0]
        mw = _mw(obj)
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                c = mw @ mesh.vertices[mesh.loops[li].vertex_index].co
                a = c.x if along_x else c.y
                uv.data[li].uv = ((a + du) / tile_u, (c.z - floor) / tile_v)
    building._set_uvs = _set_uvs

    def join(objs, name):
        """Joins meshes: each part's transform is baked into its mesh first, so the
        result needs no scene refresh to be right."""
        objs = [o for o in objs if o and o.type == "MESH"]
        if not objs:
            return None
        for o in objs:
            if o.parent is None:
                o.data.transform(o.matrix_basis)
                o.matrix_basis.identity()
                o.location, o.rotation_euler, o.scale = (0, 0, 0), (0, 0, 0), (1, 1, 1)
        ctx = dict(object=objs[0], active_object=objs[0], selected_objects=objs, selected_editable_objects=objs)
        if len(objs) > 1:
            with bpy.context.temp_override(**ctx):
                bpy.ops.object.join()
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    for mod in (khmer, colonial_parts, building, compound):
        mod.join = join


