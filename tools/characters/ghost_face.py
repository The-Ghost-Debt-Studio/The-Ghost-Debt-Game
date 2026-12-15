"""The skin of the white-dress woman's face, for the glass and the mirror (build-white-ghost.py).

Her sculpt came with one 4K sheet for the whole of her, so her face was a few blurred hundred
texels: copied to any size it stays a blur. It has a sheet of its own now (2K over a hand's
breadth, about 0.15 mm a texel), and `paint` draws on it what a face has at that size, over
the sculpt's own light and dark, which still decide where everything lies:
pores and the fine net of lines between them, creases where the scream pulls the skin, veins,
dead patches with torn edges, dry split lips, stained teeth, a wet mouth and milky eyes.
Before that `shape` sets the sculpt itself right: the nose straight, its wings a pair, the cheeks
and jaw smooth.
Everything is solid noise at the skin's own position, so no seam of the unwrap shows.
Heights are in metres.
"""
import numpy as np

from ghost_hair import unit, value_noise

# Measured on the sculpt (metres; she faces -Y, her left at +X).
MOUTH = (-.001, 1.4185, .0235, .0285)       # centre x, z and half-axes of the open mouth
TEETH = (1.4285, 1.4475)                    # from the tips up to the gum
# The neckline of her dress, a curve: cloth below it. Her throat runs back to THROAT on her right;
# what is dark in front of that is the back of a lock.
COLLAR = ((-.05, -.04, -.03, -.02, -.01, 0, .01, .04, .055), (1.312, 1.3165, 1.3255, 1.332, 1.3372, 1.3402, 1.3378, 1.3376, 1.336))
THROAT = -.066
EYES = ((-.0285, 1.5015, .0135, .0085), (.0275, 1.4985, .0150, .0060))


def tips(co, no, edges, tris):
    """The ends of the fringe and of the lock beside her left eye, which the sculpt coloured as
    the skin they lie on: thin, or standing proud of it."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    x, y, z = co.T
    brow = (x > -.0235) & (x < .035) & (z < 1.5265)           # its ridge stands proud as well
    near = (y < -.09) & ~brow & (((abs(x) < .06) & (z > 1.509)) | ((x > .034) & (x < .06) & (z > 1.474))) & (z < 1.56)
    ids = np.nonzero(near)[0]
    proud = ((co - settled(co, edges, np.ones(len(co)), 60)) * no).sum(1)
    tree = BVHTree.FromPolygons([Vector(v) for v in co], tris)
    out = np.zeros(len(co))
    for i in ids:
        back = tree.ray_cast(Vector(co[i] - no[i] * .0002), Vector(-no[i]), .0075)[0]
        out[i] = (proud[i] > .0007 and z[i] > 1.503) or back is not None
    links = np.maximum(np.bincount(edges.ravel(), minlength=len(co)), 1)
    a, b = edges.T
    for _ in range(3):                                       # the sides of a strand go with its back
        out = (out + (np.bincount(a, out[b], len(co)) + np.bincount(b, out[a], len(co))) / links) * .5
    return near & (out > .42)


def ss(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def collar(x):
    """The height of her dress's neckline at `x`."""
    return np.interp(x, *COLLAR).astype(np.float32)


def unread_hair(co, luma):
    """Hair round her face that was read as skin: tips of the fringe, the web between her throat
    and the lock beside it. Black, and nowhere skin has a reason to be (nostrils, lids, mouth)."""
    x, y, z = co.T
    mouth = np.hypot((x - MOUTH[0]) / MOUTH[2], (z - MOUTH[1]) / MOUTH[3]) < 1.3
    nose = (abs(x) < .024) & (z > 1.44) & (z < 1.49)
    eyes = np.min([np.hypot((x - ex) / .0165, (z - ez) / .012) for ex, ez, *_ in EYES], axis=0) < 1.15
    throat = (z < 1.395) & ((y > THROAT) | (x > -.008))
    beside = (x > .0385) & (x < .06) & (z > collar(x)) & (z < 1.365) & (y < .01)
    return beside | ((luma < .1) & (z > collar(x)) & (y < .01) & ~mouth & ~nose & ~eyes & ~throat)


def settled(co, edges, weight, rounds, back=0.0):
    """`co` relaxed towards its neighbours where `weight` says; with `back` (Taubin) only the
    lumps go and the form under them stays."""
    links = np.maximum(np.bincount(edges.ravel(), minlength=len(co)), 1)[:, None]
    co, (a, b) = co.copy(), edges.T
    for _ in range(rounds):
        for step in (.5, back) if back else (.5,):
            around = np.stack([np.bincount(a, co[b, k], len(co)) + np.bincount(b, co[a, k], len(co)) for k in range(3)], 1)
            co += (around / links - co) * (step * weight)[:, None]
    return co


def shape(co, edges, tris):
    """Her face set right. The sculpt's nose leaned to one side, its wings were no pair and over
    each was a pit like a second nostril; her cheeks were lumpy and her jaw ran into thorns."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    co = co.copy()

    def gone(x, y, z):
        """How surely a point is cheek, jaw, chin or brow: nothing with an edge to keep."""
        mouth = ss(1.12, 1.3, np.hypot((x - MOUTH[0]) / MOUTH[2], (z - MOUTH[1]) / MOUTH[3]))
        eyes = np.min([ss(1.5, 2.1, np.hypot((x - ex) / .0165, (z - ez) / .0115)) for ex, ez, *_ in EYES], axis=0)
        nose = 1 - ss(.026, .019, abs(x)) * ss(1.444, 1.449, z) * ss(1.515, 1.5, z)
        return mouth * eyes * nose * ss(1.372, 1.378, z) * ss(1.53, 1.522, z) * ss(-.07, -.076, y)

    # The bridge, 7 mm to her right of the middle of her eyes and mouth.
    x, y, z = co.T
    lean = np.interp(z, (1.46, 1.472, 1.486, 1.497, 1.508, 1.525), (0, .0012, .0042, .0064, .0064, 0))
    co[:, 0] += lean * np.exp(-((x + .0065) / .0125) ** 2) * ss(-.095, -.103, y)

    # The pits over the wings: the skin drawn across them.
    x, y, z = co.T
    pit = np.max([ss(.0075, .005, np.hypot(x - px, (z - pz) * .9)) for px, pz in ((-.015, 1.4705), (.0105, 1.4705))], axis=0)
    co = settled(co, edges, pit * ss(-.085, -.09, y), 400)

    # The wings and the tip: each side the mean of itself and the other, mirrored.
    for _ in range(3):
        x, y, z = co.T
        nose = ss(.027, .0205, abs(x + .0005)) * ss(1.4475, 1.4515, z) * ss(1.492, 1.48, z) * ss(-.098, -.106, y)
        tree = BVHTree.FromPolygons([Vector(v) for v in co], tris)
        move = np.zeros_like(co)
        for i in np.nonzero(nose > 0)[0]:
            hit = tree.find_nearest(Vector((-.001 - co[i, 0], co[i, 1], co[i, 2])))[0]
            move[i] = (-.001 - hit.x - co[i, 0], hit.y - co[i, 1], hit.z - co[i, 2])
        move = settled(move, edges, (nose > 0) * 1.0, 6)
        co += move * (nose * .5)[:, None]
    x, y, z = co.T
    nose = ss(.027, .0205, abs(x)) * ss(1.4475, 1.4515, z) * ss(1.51, 1.5, z) * ss(-.098, -.106, y)
    co = settled(co, edges, nose, 8, -.53)
    # Where the nose runs out into the cheek, and then the crease round each wing again.
    x, y, z = co.T
    beside = ss(.0155, .0185, abs(x)) * ss(.034, .028, abs(x)) * ss(1.45, 1.456, z) * ss(1.49, 1.482, z) * ss(-.09, -.096, y)
    co = settled(co, edges, beside, 45)
    x, y, z = co.T
    wing = np.hypot((abs(x + .0005) - .0108) / .0072, (z - 1.4625) / .0078)
    outer = ss(-.35, .25, (abs(x + .0005) - .0108) / .0072 + (z - 1.4625) / .0078 * .5) * ss(-.098, -.104, y)
    co[:, 1] += (np.exp(-((wing - 1.05) / .2) ** 2) * .0013 - ss(.95, .3, wing) * .0007) * outer

    # Cheeks, jaw, chin and brow without the lumps; the thorns along her right jaw shaved off.
    x, y, z = co.T
    co = settled(co, edges, gone(x, y, z) * ss(.052, .046, abs(x)), 110, -.53)
    x, y, z = co.T
    thorns = ss(-.021, -.026, x) * ss(-.047, -.041, x) * ss(1.378, 1.386, z) * ss(1.452, 1.444, z) * ss(-.06, -.07, y)
    co = settled(co, edges, thorns * gone(x, y, z), 40)

    # Her throat met the web beside it in a fold like folded card: rounded.
    x, y, z = co.T
    fold = ss(-.036, -.028, x) * ss(.012, .004, x) * ss(.001, .004, z - collar(x)) * ss(1.385, 1.375, z) * ss(-.076, -.07, y)
    return settled(co, edges, fold, 160)


def cells(p, size, seed, chunk=400000):
    """Distances to the nearest and second nearest of scattered points, in cells."""
    f1, f2 = np.empty(len(p), np.float32), np.empty(len(p), np.float32)
    for s in range(0, len(p), chunk):
        q = p[s:s + chunk] / size
        base = np.floor(q).astype(np.int64)
        frac = (q - base).astype(np.float32)
        a, b = np.full(len(q), 9, np.float32), np.full(len(q), 9, np.float32)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    h = ((base[:, 0] + dx) * 73856093 ^ (base[:, 1] + dy) * 19349663
                         ^ (base[:, 2] + dz) * 83492791 ^ seed)
                    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
                    h = (h ^ (h >> 15)) * 2246822519 & 0xFFFFFFFF
                    ox = dx + (h & 1023).astype(np.float32) / 1023 - frac[:, 0]
                    oy = dy + (h >> 10 & 1023).astype(np.float32) / 1023 - frac[:, 1]
                    oz = dz + (h >> 20 & 1023).astype(np.float32) / 1023 - frac[:, 2]
                    d = np.sqrt(ox * ox + oy * oy + oz * oz)
                    b = np.minimum(b, np.maximum(a, d))
                    a = np.minimum(a, d)
        f1[s:s + chunk], f2[s:s + chunk] = a, b
    return f1, f2


def fbm(p, cell, seed, octaves=4):
    total, weight, k = 0, 0, 1.0
    for o in range(octaves):
        total = total + value_noise(p, cell / 2 ** o, seed + o * 17) * k
        weight += k
        k *= .55
    return total / weight


def broadly(p, values, cell=.0022, reach=3):
    """`values` averaged over the skin around each point (a hand-sized grid, blurred): what is a
    hollow of her face, without the blotches of a few millimetres lying on it."""
    low = p.min(0) - cell * (reach * 2 + 2)
    at = (p - low) / cell
    shape = tuple((at.max(0) + reach * 2 + 3).astype(int))
    whole = np.floor(at + .5).astype(np.int64)
    flat = np.ravel_multi_index(whole.T, shape)
    total = np.bincount(flat, values, np.prod(shape)).reshape(shape)
    count = np.bincount(flat, minlength=np.prod(shape)).reshape(shape).astype(np.float64)
    for axis in range(3):
        for _ in range(reach):
            total = total * .5 + (np.roll(total, 1, axis) + np.roll(total, -1, axis)) * .25
            count = count * .5 + (np.roll(count, 1, axis) + np.roll(count, -1, axis)) * .25
    mean = total / np.maximum(count, 1e-6)
    base = np.floor(at).astype(np.int64)
    f = at - base
    out = np.zeros(len(p))
    weight = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                i = tuple((base + (dx, dy, dz)).T)
                k = np.prod(np.where((dx, dy, dz), f, 1 - f), axis=1) * (count[i] > 1e-5)
                out += mean[i] * k
                weight += k
    return (out / np.maximum(weight, 1e-6)).astype(np.float32)


def ridge(p, cell, seed, width):
    """Thin branching lines: where smooth noise crosses its middle."""
    return np.clip(1 - abs(value_noise(p, cell, seed) * 2 - 1) / width, 0, 1)


def paint(place, colour, normal, orm, hair):
    """Draws on the (size, size, 4) pixel arrays of her face's sheet, in place. `hair`: the share
    of each texel that is a lock lying over the skin, which is left alone."""
    size = len(place)
    ys, xs = np.nonzero(abs(place).sum(-1) > 1e-6)
    p = place[ys, xs].astype(np.float64)
    x, y, z = (p[:, i].astype(np.float32) for i in range(3))
    old = colour[ys, xs, :3].copy()
    luma = old @ np.array((.2126, .7152, .0722), np.float32)
    # The pits over the wings of her nose are gone (shape): so is the black in them.
    pit = np.max([ss(.0095, .005, np.hypot(x - px, z - 1.4705)) for px in (-.0145, .0105)], axis=0) * ss(1.462, 1.466, z)
    luma = luma + pit * np.maximum(.46 - luma, 0)
    orm[ys, xs, 0] += pit * np.maximum(.5 - orm[ys, xs, 0], 0)
    orm[ys, xs, 0] += ss(1.385, 1.37, z) * ss(THROAT - .004, THROAT + .006, y) * np.maximum(.42 - orm[ys, xs, 0], 0)
    # The sides of her throat were painted as black as the hair: skin in shade instead.
    throat = ss(1.392, 1.372, z) * ss(THROAT - .004, THROAT + .006, y)
    luma = luma + throat * np.maximum(.3 + .45 * luma - luma, 0)

    # --- where is what ------------------------------------------------------------------------
    mx, mz, ma, mb = MOUTH
    ring = np.hypot((x - mx) / ma, (z - mz) / mb)            # 1 on the rim of the open mouth
    angle = np.arctan2((z - mz) / mb, (x - mx) / ma)
    opening = ss(1.12, .95, ring)
    teeth = ss(.0222, .0208, abs(x - mx)) * ss(.34, .46, luma) * ss(TEETH[0] - .006, TEETH[0] - .002, z) * ss(1.452, 1.448, z)
    flesh = opening * (1 - teeth) * ss(.42, .26, luma)
    lips = np.where(ring < 1.13, ss(.8, .95, ring), np.exp(-((ring - 1.13) / .11) ** 2)) * (1 - teeth) * (1 - flesh)
    eye = np.zeros(len(p), np.float32)
    socket = np.zeros(len(p), np.float32)
    iris = np.full(len(p), 9, np.float32)
    for ex, ez, ea, eb in EYES:
        r = np.hypot((x - ex) / ea, (z - ez) / eb)
        eye = np.maximum(eye, ss(1.05, .8, r) * ss(.4, .6, luma))
        socket = np.maximum(socket, ss(2.7, 1.1, np.hypot((x - ex) / .0165, (z - ez) / .0125)))
        iris = np.minimum(iris, np.hypot(x - ex, z - ez + .0005))
    skin = (1 - teeth) * (1 - flesh) * (1 - eye)

    # --- the sculpt's light and dark, its blurred edges torn --------------------------------------
    warp = np.stack([value_noise(p, .006, s) for s in (3, 5, 7)], 1) - .5
    q = p + warp * .0035
    broad, small = fbm(q, .0065, 101), fbm(q, .0017, 131, 3)
    # The sculpt's dark spots are mould on a wall; on skin the same blood lies under it, soft and
    # pale. Only what is dark over a wider reach, the hollows, stays as dark as she was made.
    hollow = broadly(p, luma)
    # Her throat is one skin from side to side, darker under the jaw and towards the hair.
    side = np.clip(.46 - 7 * np.maximum(abs(x - .012) - .014, 0) - 5 * np.maximum(z - 1.355, 0), .2, .46)
    hollow += (side - hollow) * throat * .8
    torn = hollow + (luma - hollow) * .3 * (1 - throat) + (broad - .5) * .16 + (small - .5) * .1
    patch = .35 * hollow + .65 * ss(.12, .56, torn)
    bone, livid, dead = (np.array(c, np.float32) for c in ((.80, .775, .725), (.475, .452, .458), (.135, .105, .105)))
    t = patch[:, None]
    tone = np.where(t > .5, livid + (bone - livid) * ss(.5, .92, t), dead + (livid - dead) * ss(.06, .5, t))
    # Her own face first: the paint keeps the sculpt's brightness and lends it an edge and a hue.
    new = old * .12 + tone * .88

    # --- the living scale of skin -----------------------------------------------------------------
    f1, f2 = cells(p + warp * .0006, .00115, 211)
    net = np.clip(1 - (f2 - f1) / .2, 0, 1)                  # the fine lines between the pores
    g1, _ = cells(p, .00175, 223)
    oily = ss(.03, .012, abs(x)) * ss(1.39, 1.45, z)          # nose, brow, chin: bigger pores
    pore = np.clip(1 - g1 / (.2 + .1 * oily), 0, 1) ** .7 * ss(.3, .55, value_noise(p, .0045, 227) + oily * .25)
    grit = value_noise(p, .00042, 229)
    crack_a, crack_b = cells(p * np.array((1, 1, .62)) + warp * .0024, .0058, 233)
    dry = ss(.52, .7, value_noise(p, .014, 239)) * ss(.8, .4, patch)
    crack = np.clip(1 - (crack_b - crack_a) / .055, 0, 1) * np.maximum(dry, lips * .7) * (1 - throat)

    # Her throat strained by the scream: two cords down to the collar, the hollow between them, and
    # the rings every neck has.
    sway = (value_noise(p, .02, 401) - .5) * .004
    cord = sum(np.exp(-((x - cx - (z - 1.35) * lean + sway) / .0042) ** 2) for cx, lean in ((-.006, -.35), (.027, .3)))
    folds = value_noise(np.stack((x * .12, y * .12, z + sway * .5), 1).astype(np.float64), .0052, 403)
    folds = np.clip(1 - abs(folds * 2 - 1) / .16, 0, 1) * ss(.3, .6, value_noise(p, .013, 409))

    # Creases: out from the rim of the scream, under the eyes, along the brow.
    wob = (value_noise(p, .0075, 241) - .5) * .5
    out = value_noise(np.stack((angle * .05 + wob * .004, ring * .0035, 0 * z), 1).astype(np.float64), .0032, 251)
    fan = np.clip(1 - abs(out * 2 - 1) / .2, 0, 1) * ss(1.05, 1.2, ring) * ss(1.95, 1.35, ring)
    sag = sum(np.exp(-((x - ex) / .016) ** 2) for ex, *_ in EYES) * .006
    level = value_noise(np.stack((x * .3, y * .3, z + sag + (broad - .5) * .006), 1).astype(np.float64), .0019, 257)
    lines = np.clip(1 - abs(level * 2 - 1) / .3, 0, 1) * ss(.42, .66, value_noise(p, .0048, 259)) * .42
    under = lines * np.maximum(socket * ss(.004, -.004, z - 1.5), ss(1.515, 1.528, z) * .8)
    crease = np.maximum(fan, under) * ss(.2, .5, value_noise(p, .011, 263))

    # --- colour -------------------------------------------------------------------------------------
    # Nothing is drawn below the collar, whose cloth is ghost_hair.grain's.
    deep = ridge(p + warp * .011, .021, 271, .085) * ss(.38, .6, value_noise(p, .024, 277))
    thin = ridge(p + warp * .007, .0105, 281, .055) * ss(.42, .62, value_noise(p, .017, 283))
    vein = np.clip(deep * .8 + thin * .65, 0, 1)
    red = ridge(p + warp * .005, .0052, 293, .07) * np.maximum(socket, np.exp(-((ring - 1.25) / .2) ** 2)) * ss(.45, .7, small)
    shade = (1 - .34 * pore) * (1 - .2 * net) * (1 - .62 * crack) * (1 - .38 * crease) * (.93 + .14 * grit)
    new = new * shade[:, None]
    new *= (1 - throat * (.22 * folds + .16 * (1 - np.clip(cord, 0, 1))))[:, None]
    new *= 1 - vein[:, None] * np.array((.36, .27, .15), np.float32)
    new *= 1 - red[:, None] * np.array((.16, .42, .42), np.float32)
    # Bruised lids: the eyes sit in old blood.
    new *= 1 - (socket * .25 * (.6 + .8 * broad))[:, None] * np.array((.62, .95, .82), np.float32)
    freckle = ss(.8, .87, value_noise(p, .0021, 307)) * ss(.5, .7, value_noise(p, .02, 311))
    new *= 1 - freckle[:, None] * np.array((.3, .42, .5), np.float32)
    raw = lips * (.55 + .6 * small)
    new += (np.array((.215, .145, .135), np.float32) * (.7 + .7 * broad)[:, None] - new) * np.clip(raw, 0, .8)[:, None]

    # Teeth: ivory, brown at the gum and between them, crazed down their length.
    root = ss(TEETH[0] + .004, TEETH[1], z)
    craze = ridge(p * np.array((1, 1, .12)), .0016, 313, .1)
    stain = fbm(p * np.array((1, 1, .45)), .0042, 317, 3)
    ivory = np.array((.735, .675, .545), np.float32) * (.82 + .3 * ss(.3, .8, luma))[:, None]
    brown = np.array((.27, .165, .085), np.float32)
    bite = ivory + (brown - ivory) * np.clip(root ** 1.6 * .85 + ss(.52, .78, stain) * .5 + craze * .28, 0, .92)[:, None]
    bite *= (.55 + .45 * ss(.36, .62, luma))[:, None]
    new += (bite - new) * teeth[:, None]

    # The mouth behind them: dark wet flesh, the tongue's grain, strings of spit catching light.
    bump, _ = cells(p, .00135, 331)
    wet = np.array((.118, .05, .047), np.float32) * (.35 + 1.5 * ss(.02, .2, luma) + .35 * (broad - .5))[:, None]
    wet *= (.72 + .4 * ss(.55, .15, bump))[:, None]
    new += (wet - new) * flesh[:, None]

    # Eyes gone milky: a film over what was the iris, small vessels from the corners.
    vessel = ridge(p + warp * .004, .0034, 337, .085) * ss(.0035, .0085, iris) * ss(.4, .62, value_noise(p, .005, 347))
    milk = np.array((.80, .785, .745), np.float32) * (.88 + .18 * broad)[:, None]
    fog = ss(.0052, .0040, iris) * (.75 + .5 * (small - .5))
    rim = np.exp(-((iris - .0047) / .0006) ** 2)
    milk = milk * (1 - fog[:, None] * np.array((.30, .235, .19), np.float32)) * (1 - rim * .3)[:, None]
    milk *= 1 - (ss(.0019, .0011, iris) * .42)[:, None]
    milk *= 1 - vessel[:, None] * np.array((.18, .55, .55), np.float32)
    new += (milk - new) * eye[:, None]

    # Under the dress's white, or the lamp at arm's length burns the pores away.
    new *= .75
    own = ((1 - hair[ys, xs]) * ss(-.0005, .0005, z - collar(x)))[:, None]
    colour[ys, xs, :3] = np.clip(old + (new - old) * own, 0, 1)

    # --- relief -------------------------------------------------------------------------------------
    h = skin * (-pore * .00011 - net * .000042 - crack * .00019 - crease * .00017 + (grit - .5) * .00003
                + (small - .5) * .00017 + (broad - .5) * .00016 + vein * .00009)
    h += throat * (cord * .0011 - folds * .00028)
    h += teeth * (-craze * .00003 + (stain - .5) * .00006)
    h += flesh * ((.5 - bump) * .0001 + (broad - .5) * .00035)
    h += eye * (vessel * .00002 - rim * .00003)
    height = np.zeros((size, size), np.float32)
    height[ys, xs] = h * own[:, 0]
    filled = np.zeros((size, size), bool)
    filled[ys, xs] = True

    def slope(axis):
        a, b = np.roll(height, -1, axis), np.roll(height, 1, axis)
        both = np.roll(filled, -1, axis) & np.roll(filled, 1, axis) & filled
        apart = np.linalg.norm(np.roll(place, -1, axis) - np.roll(place, 1, axis), axis=-1)
        good = both & (apart > 1e-7) & (apart < .002)
        return np.where(good, (a - b) / np.maximum(apart, 1e-7), 0)

    n = normal[..., :3] * 2 - 1
    n[..., 0] -= slope(1) * np.maximum(n[..., 2], .3)
    n[..., 1] -= slope(0) * np.maximum(n[..., 2], .3)
    normal[..., :3] = unit(n) * .5 + .5

    # --- shine --------------------------------------------------------------------------------------
    sweat = .57 - .1 * oily - .08 * socket - .07 * (broad - .5) + .12 * pore + .16 * crack + .1 * dry + .06 * net
    rough = sweat * skin + teeth * (.2 + .25 * root + .15 * stain) + flesh * (.52 + .2 * small) + eye * .09
    rough -= lips * .12 * skin
    # Dry in the corners of her eyes, where the moon would show as a blue spark. Nowhere else: a
    # dull shadow is a flat grey one.
    rough += skin * .35 * ss(.45, .15, hollow) * ss(.3, .7, socket)
    orm[ys, xs, 1] += (np.clip(rough, .08, .95) - orm[ys, xs, 1]) * own[:, 0]
    # The night sky has no business at the bottom of a throat, or in the hollows of her brow.
    orm[ys, xs, 0] *= 1 - np.maximum(flesh * .7, skin * .75 * ss(.4, .12, hollow)) * own[:, 0]
    orm[ys, xs, 2] *= 1 - own[:, 0]
    print('FACE_PAINTED', len(ys), 'texels, teeth', int((teeth > .5).sum()), 'mouth', int((flesh > .5).sum()),
          'eyes', int((eye > .5).sum()), flush=True)
