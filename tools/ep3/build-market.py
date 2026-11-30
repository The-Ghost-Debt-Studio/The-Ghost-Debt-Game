"""Builds Episode 3's floating market (tools/ep3/market/plan.py) into an empty scene and
saves it for tools/ep3/rebuild-market.py to place in the area (November 2026).

    blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-market.py -- OUT.blend

Floating houses on bamboo rafts along a plank street, the cross alley, the back rafts,
the sala, the half-sunk house, the walks, every trade's goods, and the crossing's
landmarks. Uses the clinic's fast kit (tools/ep3/clinic/fastkit.py).
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "tools/areas"), str(ROOT / "tools/ep3/clinic"), str(ROOT / "tools/ep3/market"),
                str(ROOT / "tools/ep3")]
OUT = sys.argv[sys.argv.index("--") + 1]

from fastkit import patch  # noqa: E402


def market_materials():
    from kit import library_material, plain
    from materials import clinic_materials
    m = clinic_materials()
    m.update({
        "bamboo": plain("M_ep3_bamboo_culm", (.42, .35, .19), rough=.55),
        "bamboo_wall": library_material("bamboo_wall", "M_ep3_bamboo_wall"),
        "plank_wall": library_material("old_planks_02", "M_ep3_market_planks", tint=(.85, .8, .72)),
        "thatch": library_material("thatch_roof_angled", "M_ep3_palm_thatch", tint=(.75, .7, .6)),
        "tiles_roof": library_material("clay_roof_tiles_02", "M_ep3_clay_tiles"),
        "shutter_wood": library_material("wood_shutter", "M_ep3_market_shutter", tile=1.0),
        "dark": library_material("dark_wood", "M_ep3_market_dark"),
        "pole": library_material("bark_brown_02", "M_ep3_market_pole", tint=(.6, .55, .48)),
    })
    m["thatch"].use_backface_culling = False
    m["bamboo_wall"].use_backface_culling = False
    return m


def sunk_house(cx, huts, P):
    """A house the last flood half sank: built whole, then tilted into the water with
    part of its roof gone; not walkable."""
    s = P.SUNK
    before = set(cx.coll.objects)
    huts.house(cx, ("sunk", "Sunk house", s["x0"], s["x1"], s["y0"], s["y1"], 2.4, "", "tin", "bamboo", "sunk"))
    new = [o for o in cx.coll.objects if o not in before]
    pivot = bpy.data.objects.new("sunk_house", None)
    cx.coll.objects.link(pivot)
    centre = Vector(((s["x0"] + s["x1"]) / 2, (s["y0"] + s["y1"]) / 2, 0.7))
    pivot.location = centre
    for o in new:
        if o.name.startswith("col_"):
            bpy.data.objects.remove(o)
            continue
        if o.type == "MESH" and "_sheet" in o.name and cx.rng.random() < 0.35:
            bpy.data.objects.remove(o)
            continue
        if o.parent is None:
            o.parent = pivot
            o.matrix_parent_inverse = Matrix.Translation(-centre)
    pivot.rotation_euler = (math.radians(s["tilt"][0]), math.radians(s["tilt"][1]), 0)
    pivot.location.z = s["z"]


def sala(cx, huts, B, P):
    s = P.SALA
    m = cx.m
    huts.raft(cx, "sala", s["x0"], s["x1"], s["y0"], s["y1"], s["z"], "x")
    posts = []
    for x in (s["x0"] + .2, (s["x0"] + s["x1"]) / 2, s["x1"] - .2):
        for y in (s["y0"] + .2, s["y1"] - .2):
            posts.append(huts.tube(f"sala_post", cx.coll, [(x, y, s["z"]), (x, y, s["z"] + 2.6)], .1, m["dark"], sides=8))
    huts.join(posts, "sala_posts")
    huts.tile_roof(cx, "sala_roof", s["x0"], s["x1"], s["y0"], s["y1"], s["z"] + 2.6, "x")
    B.balustrade(cx, "sala_rail_w", (s["x0"], s["y0"]), (s["x0"], s["y1"]), s["z"], height=.6)
    B.balustrade(cx, "sala_rail_e", (s["x1"], s["y0"]), (s["x1"], s["y1"]), s["z"], height=.6)
    B.balustrade(cx, "sala_rail_n", (s["x0"], s["y1"]), (s["x1"], s["y1"]), s["z"], height=.6)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.data.collections.new("ep3_market")
    bpy.context.scene.collection.children.link(coll)
    patch()
    import building as B
    import compound
    import huts
    import market_plan as P
    from goods import dress_market
    cx = huts.MarketCtx(coll, market_materials(), seed=1930)
    for spec in P.HOUSES:
        huts.house(cx, spec)
    st, aw, ae = P.STREET, P.ALLEY_W, P.ALLEY_E
    huts.raft(cx, "street", st["x0"], st["x1"], st["y0"], st["y1"], P.DECK, "y")
    huts.raft(cx, "alley_w", aw["x0"], aw["x1"], aw["y0"], aw["y1"], P.DECK, "x")
    huts.raft(cx, "alley_e", ae["x0"], ae["x1"], ae["y0"], ae["y1"], P.DECK, "x")
    sr = P.SPIRIT_RAFT
    huts.raft(cx, "spirit_raft", sr["x0"], sr["x1"], sr["y0"], sr["y1"], P.DECK, "x")
    sala(cx, huts, B, P)
    sunk_house(cx, huts, P)
    for wid, pts, width, kind in P.WALKS:
        compound.plank_walk(cx, wid, pts, width, kind)
    dress_market(coll, cx.m)
    for o in list(bpy.context.scene.collection.objects):
        bpy.context.scene.collection.objects.unlink(o)
        coll.objects.link(o)
    for c in list(bpy.context.scene.collection.children):
        if c.name.startswith("_"):
            for o in list(c.objects):
                if o.name in coll.objects:
                    c.objects.unlink(o)
    bpy.context.view_layer.update()
    print(f"Market: {len(coll.objects)} objects", flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)


main()
