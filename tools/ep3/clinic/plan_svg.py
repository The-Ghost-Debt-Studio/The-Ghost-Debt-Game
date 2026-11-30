"""Draws the clinic compound plan (tools/ep3/clinic/plan.py) as an SVG for review.

    python3 tools/ep3/clinic/plan_svg.py out.svg

Ground floor and outbuildings on the left, the upper floor and the cellar on the right.
North (+Y) is up.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import plan as P  # noqa: E402

S = 15  # px per metre
COLOURS = {
    "door": "#7a5a2a", "double": "#7a5a2a", "arch": "#b0a080", "jammed": "#b03020", "chained": "#b03020",
    "broken": "#c08030", "counter": "#507050", "breach": "#203040", "window": "#5a7aa0",
}
ROOM_FILL = {
    "corridor": "#e4dcc6", "ward": "#c9d4cc", "station": "#d8d0b0", "linen": "#c8d8b8", "stairs": "#d8c8b0",
}


def esc(t):
    return t.replace("&", "&amp;").replace("'", "&#39;")


class Sheet:
    def __init__(self, ox, oy, x0, x1, y0, y1, title):
        self.ox, self.oy, self.x0, self.y1 = ox, oy, x0, y1
        self.w, self.h = (x1 - x0) * S, (y1 - y0) * S
        self.out = [f"<g><text x='{ox}' y='{oy - 10}' class='m'>{esc(title)}</text>",
                    f"<rect x='{ox}' y='{oy}' width='{self.w}' height='{self.h}' fill='url(#water)' stroke='#2a2418'/>"]

    def p(self, x, y):
        return self.ox + (x - self.x0) * S, self.oy + (self.y1 - y) * S

    def rect(self, x0, x1, y0, y1, fill, stroke="#2a2418", sw=1.0, dash=None):
        a, b = self.p(x0, y1)
        d = f" stroke-dasharray='{dash}'" if dash else ""
        self.out.append(f"<rect x='{a:.1f}' y='{b:.1f}' width='{(x1 - x0) * S:.1f}' height='{(y1 - y0) * S:.1f}' "
                        f"fill='{fill}' stroke='{stroke}' stroke-width='{sw}'{d}/>")

    def text(self, x, y, t, cls="s", fill="#2a2418", anchor="middle"):
        a, b = self.p(x, y)
        self.out.append(f"<text x='{a:.1f}' y='{b:.1f}' class='{cls}' fill='{fill}' text-anchor='{anchor}'>{esc(t)}</text>")

    def line(self, pts, stroke, sw, dash=None):
        d = " ".join(f"{a:.1f},{b:.1f}" for a, b in (self.p(x, y) for x, y, *_ in pts))
        da = f" stroke-dasharray='{dash}'" if dash else ""
        self.out.append(f"<polyline points='{d}' fill='none' stroke='{stroke}' stroke-width='{sw}'{da}/>")

    def opening(self, x, y, w, kind, rooms):
        horiz = any(abs(y - r[4]) < 1e-6 or abs(y - r[5]) < 1e-6 for r in rooms if r[2] - 1e-6 <= x <= r[3] + 1e-6)
        c = COLOURS.get(kind, "#000")
        if horiz:
            self.line([(x - w / 2, y), (x + w / 2, y)], c, 5)
        else:
            self.line([(x, y - w / 2), (x, y + w / 2)], c, 5)

    def svg(self):
        return "\n".join(self.out) + "</g>"


def fill_for(rid):
    for k, v in ROOM_FILL.items():
        if rid.startswith(k):
            return v
    return "#ece4cf"


def rooms_sheet(sheet, rooms, openings, level):
    for rid, label, x0, x1, y0, y1 in rooms:
        sheet.rect(x0, x1, y0, y1, fill_for(rid), sw=2)
        sheet.text((x0 + x1) / 2, (y0 + y1) / 2, label)
    for lv, x, y, w, kind in openings:
        if lv == level:
            sheet.opening(x, y, w, kind, rooms)


def main(out):
    parts = []
    g = Sheet(30, 100, -28, 28, -20, 30, "Ground floor, cellar ramp and the compound (water level −0.08, clinic floor −0.5)")
    for vid, x0, x1, y0, y1, z, roofed in P.VERANDAS:
        if z < 1:
            g.rect(x0, x1, y0, y1, "#d6c29a", dash="4 3")
    for wid, pts, width, kind in P.WALKS:
        g.line(pts, "#8a6a3a", width * S * .6, "6 4" if kind == "broken" else None)
    rooms_sheet(g, P.CLINIC_GROUND, P.OPENINGS, "g")
    ph = P.PUMP_HOUSE
    g.rect(ph["x0"], ph["x1"], ph["y0"], ph["y1"], "#bdb6aa", sw=3)
    g.text(0, 25, "Pump house (masonry)")
    g.text(0, 23.6, "cellar below")
    r = P.CELLAR_RAMP
    g.rect(r["x0"], r["x1"], r["y0"], r["y1"], "none", "#203040", 1.5, "3 2")
    g.text((r["x0"] + r["x1"]) / 2, r["y0"] + .8, "ramp ↓")
    for oid, label, x0, x1, y0, y1, z, wh, rooms, roof in P.OUTBUILDINGS:
        g.rect(x0, x1, y0, y1, "#ddd0b8", sw=2.5)
        rooms_sheet(g, rooms, [(oid, x, y, w, k) for o, x, y, w, k in P.OUT_OPENINGS if o == oid], oid)
    s = P.STAIR
    g.rect(s["x0"], s["x1"], s["y0"], s["y1"], "none", "#5a4a30", 1, "2 2")
    t = P.WATER_TOWER
    a, b = g.p(t["x"], t["y"])
    g.out.append(f"<circle cx='{a}' cy='{b}' r='{t['tank_r'] * S}' fill='#8a8170' stroke='#2a2418'/>")
    g.text(t["x"], t["y"] - 2, "water tower")
    i = P.ISLET
    a, b = g.p(i["x"], i["y"])
    g.out.append(f"<circle cx='{a}' cy='{b}' r='{i['r'] * S}' fill='#b8a080' stroke='#2a2418'/>")
    g.text(i["x"], i["y"] - .3, "drowned stupa")
    g.line([(-12, 4), (-17, 9), (-19, 14), (-22, 18)], "#7a2318", 3, "5 4")
    g.text(-22, 19.2, "last stilt", fill="#7a2318")
    g.text(0, -19.6, "landing · spawn", fill="#2a5aa0")
    for name, (x, y, z) in P.ANCHORS.items():
        a, b = g.p(x, y)
        g.out.append(f"<circle cx='{a:.1f}' cy='{b:.1f}' r='4' fill='#e09a3a' stroke='#5a3a10'/>")
    parts.append(g.svg())

    u = Sheet(900, 100, -16, 13, -13, 13, "Upper floor (dry, Z 3.35)")
    for vid, x0, x1, y0, y1, z, roofed in P.VERANDAS:
        if z > 1:
            u.rect(x0, x1, y0, y1, "#d6c29a", dash="4 3")
    rooms_sheet(u, P.CLINIC_UPPER, P.OPENINGS, "u")
    u.rect(*P.STAIR_VOID, "#a09078")
    u.text(1, 6.5, "stair")
    parts.append(u.svg())

    c = Sheet(900, 560, -9, 9, 11, 29, "Cellar (Z −1.6, chest-deep until the pump runs)")
    rooms_sheet(c, P.CELLAR_ROOMS, [], "c")
    c.rect(r["x0"], r["x1"], r["y0"], r["y1"], "none", "#203040", 1.5, "3 2")
    parts.append(c.svg())

    legend = "".join(
        f"<line x1='{1360}' y1='{120 + 20 * k}' x2='{1390}' y2='{120 + 20 * k}' stroke='{c}' stroke-width='5'/>"
        f"<text x='1398' y='{124 + 20 * k}' class='s'>{k_}</text>" for k, (k_, c) in enumerate(COLOURS.items()))
    legend += "<circle cx='1375' cy='310' r='4' fill='#e09a3a'/><text x='1398' y='314' class='s'>gameplay object</text>"
    svg = f"""<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='880' viewBox='0 0 1600 880'>
<defs><pattern id='water' width='14' height='14' patternUnits='userSpaceOnUse'><rect width='14' height='14' fill='#a9bbb5'/>
<path d='M0 7 q3.5 -3 7 0 t7 0' stroke='#93a8a2' fill='none'/></pattern></defs>
<style>text{{font-family:Georgia,serif}} .s{{font-size:10px}} .m{{font-size:14px;font-weight:bold}} .h{{font-size:20px;font-weight:bold}}</style>
<rect width='1600' height='880' fill='#e9e2d0'/>
<text x='30' y='40' class='h'>Episode 3 · Drowned clinic compound, round 2 plan</text>
<text x='30' y='62' class='s' style='font-size:12px'>Corridor ring round the nurses' station; second loop through the maternity annex and the landing walk; dry upper floor; masonry pump house over the cellar; six outbuildings.</text>
{''.join(parts)}{legend}</svg>"""
    Path(out).write_text(svg)


if __name__ == "__main__":
    main(sys.argv[1])
