"""The floating market on the Tonle Sap (Episode 3, Act I), redesign of November 2026.

One plan drives the build (tools/ep3/build-market.py) and the game's anchors. Axes are
the area's local axes under `village_axes`: X = the game's x (east), Y = minus the game's
z (north), Z = the game's y (up), metres. Sora arrives at the south of the street facing
north; Pa Lok's raft and boat are to the south-west, by the open lake.

A floating village of the 1930s: houses on rafts of lashed bamboo bundles, walls of
woven bamboo or planks, roofs of palm thatch or old corrugated iron, a Chinese shop under
clay tiles, shopfronts that open by propping their big top-hung shutters up as awnings.
One plank street runs north to a floating sala; an alley crosses it to the back rafts
(laundry, pig pens, the net-mender's shed, a family home, the spirit house, a house the
last flood half sank). Boats moor along every edge.
"""

DECK = 0.7     # the rafts' plank decks (the market's walking level)
LAKE = -0.08

STREET = dict(x0=-65.5, x1=-62.5, y0=-18.0, y1=22.0)
ALLEY_W = dict(x0=-84.0, x1=-65.5, y0=2.0, y1=4.5)
ALLEY_E = dict(x0=-62.5, x1=-46.0, y0=2.0, y1=4.5)

# (id, label, x0, x1, y0, y1, wall height, front side, roof, walls, kind)
#   front: the side that opens as a shopfront (e/w/n/s) or "" for a closed house;
#   roof: thatch, tin, tiles, lean (a tin lean-to), none;
#   walls: bamboo, plank, mixed, open (posts only).
HOUSES = [
    ("noodle", "Noodle shop", -73.0, -65.5, -9.0, -2.2, 2.5, "e", "thatch", "bamboo", "noodle"),
    ("fishrack", "Fish-drying raft", -71.0, -65.5, -2.0, 1.8, 0.0, "", "none", "open", "fishrack"),
    ("tea", "Tea shop", -72.0, -65.5, 4.7, 11.0, 2.6, "e", "tin", "plank", "tea"),
    ("herbal", "Chinese herbalist", -71.0, -65.5, 11.2, 18.0, 2.7, "e", "tiles", "plank", "herbal"),
    ("rice", "Rice and dry goods", -62.5, -56.0, -16.0, -10.0, 2.6, "w", "tin", "plank", "rice"),
    ("pottery", "Potter's raft", -62.5, -55.0, -8.0, -2.2, 2.4, "w", "thatch", "bamboo", "pottery"),
    ("fishmarket", "Fish market", -62.5, -56.0, -2.0, 1.8, 2.3, "w", "lean", "open", "fishmarket"),
    ("barber", "Barber and tailor", -62.5, -55.0, 4.7, 11.0, 2.5, "w", "tin", "mixed", "barber"),
    ("boatyard", "Boat builder", -62.5, -54.0, 11.2, 18.0, 2.8, "w", "lean", "open", "boatyard"),
    ("laundry", "Laundry house", -82.0, -75.0, -4.0, 1.6, 2.4, "n", "thatch", "bamboo", "laundry"),
    ("pigs", "Pig pens", -82.0, -76.0, 4.9, 9.0, 1.9, "", "lean", "open", "pigs"),
    ("nets", "Net-mender's shed", -84.0, -77.0, 11.0, 16.0, 2.5, "s", "thatch", "open", "nets"),
    ("home", "Family home", -53.0, -46.0, 4.9, 11.0, 2.5, "s", "thatch", "bamboo", "home"),
    ("lok", "Pa Lok's raft", -77.0, -70.0, -13.5, -9.5, 2.2, "e", "lean", "open", "lok"),
]
# The house the last flood half sank: tilted, roof fallen in, not walkable.
SUNK = dict(x0=-54.0, x1=-48.0, y0=-13.0, y1=-7.0, z=0.15, tilt=(-7.0, 5.0))
SPIRIT_RAFT = dict(x0=-51.0, x1=-48.0, y0=-2.0, y1=1.0)
SALA = dict(x0=-68.0, x1=-60.0, y0=23.0, y1=29.0, z=0.95)

# Plank walks between rafts: (id, [(x, y, z)], width, kind).
WALKS = [
    ("lok_walk", [(-65.5, -11.5, DECK), (-70.0, -11.5, DECK)], 1.4, "plank"),
    ("nets_walk", [(-80.0, 4.5, DECK), (-80.0, 11.0, DECK)], 1.2, "plank"),
    ("pigs_walk", [(-79.0, 4.5, DECK), (-79.0, 4.9, DECK)], 1.2, "plank"),
    ("laundry_walk", [(-78.5, 2.0, DECK), (-78.5, 1.6, DECK)], 1.2, "plank"),
    ("home_walk", [(-49.5, 4.5, DECK), (-49.5, 4.9, DECK)], 1.2, "plank"),
    ("spirit_walk", [(-49.5, 2.0, DECK), (-49.5, 1.0, DECK)], 1.0, "plank"),
    ("sala_steps", [(-64.0, 22.0, DECK), (-64.0, 23.0, 0.95)], 2.4, "plank"),
]

# Where boats lie: (name prefix in the area, x, y, heading in degrees along +X).
MOORINGS = [
    ("lok_sampan", -74.0, -15.3, 0.0),
    ("market_sampan_0", -67.6, -15.5, 90.0),
    ("market_sampan_1", -60.4, -18.5, 92.0),
    ("market_sampan_2", -58.0, 19.8, 4.0),
    ("market_sampan_3", -86.5, -1.5, 86.0),
    ("market_sampan_4", -45.0, 13.5, 95.0),
]

# The people of Act I: interact roots and residents, local (x, y, z).
PEOPLE = {
    "interact_seller": (-71.0, -4.0, 1.6),
    "interact_lok": (-72.0, -11.6, 1.6),
    "interact_vuthy": (-63.0, 3.2, 1.6),
    "interact_boat": (-74.0, -14.0, 0.9),
    "market_resident_0": (-56.6, 6.4, DECK),
    "market_resident_1": (-70.0, 7.4, DECK),
    "market_resident_2": (-56.6, -3.4, DECK),
    "market_resident_3": (-64.0, 13.0, DECK),
}
# Market lamps the game lights: name -> (x, y, z) of the flame.
LAMPS = {
    "light_flame_market_0": (-69.2, -5.4, 2.05),
    "light_flame_market_1": (-62.3, 4.6, 2.45),
    "light_flame_market_2": (-57.6, 7.6, 2.05),
    "light_flame_lok_lamp": (-73.7, -12.3, 1.23),
}

# The crossing (game: x from -74 to 4.5, z = 15 + 8 sin(t pi)); landmarks along it.
def crossing(t):
    import math
    return (-74.0 + t * 78.5, -(15.0 + 8.0 * math.sin(t * math.pi)))
