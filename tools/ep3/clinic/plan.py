"""The Drowned Village clinic compound (Episode 3, redesign of November 2026).

One plan drives the Blender build (tools/ep3/rebuild-clinic.py) and the plan drawing
(tools/ep3/clinic/plan_svg.py). Coordinates are the area's local axes under
`village_axes`: X = the game's x (east), Y = minus the game's z (north), Z = the game's y
(up), metres. The landing faces south (-Y); the old clinic's spawn, cellar, vault and
roof escape keep their places.

The compound is built the way survival-horror houses are: rooms that loop (a corridor
ring round the nurses' station, a second loop out through the maternity annex and back
along the landing walk), doors that only open from one side, a dry upper floor over a
flooded ground floor, a cellar under a masonry pump house, and outbuildings that are
optional but hold what the main building lacks.
"""

# Levels (Z of the walking surface).
LAKE = -0.08          # open water
GROUND = -0.5         # the clinic's sunken ground floor (flooded to the knee and above)
DRY = 0.64            # verandas, landing, pump house: just above the water
UPPER = 3.35          # the upper floor
CELLAR = -1.6         # the cellar floor under the pump house
STOREY = 3.85         # ground floor to upper floor
CEIL_G = 3.1          # underside of the ground-floor ceiling
WALL_UP = 3.0         # upper storey wall height

# A room: (id, label, x0, x1, y0, y1). Rooms on one level tile without overlaps; the
# walls are found from the room edges (shared edge = partition, open edge = outside).
CLINIC_GROUND = [
    ("dispensary", "Dispensary", -12, -5, -10, -3),
    ("reception", "Reception and waiting", -5, 5, -10, -3),
    ("consulting", "Consulting room", 5, 12, -10, -3),
    ("corridor_s", "Corridor", -5, 5, -3, 0),
    ("corridor_w", "Corridor", -5, -2, 0, 9),
    ("corridor_e", "Corridor", 2, 5, 0, 9),
    ("corridor_n", "Corridor", -5, 5, 9, 12),
    ("station", "Nurses' station", -2, 2, 0, 4),
    ("linen", "Linen store", -2, 0, 4, 9),
    ("stairs", "Stair hall", 0, 2, 4, 9),
    ("ward_women", "Women's ward", -12, -5, -3, 9),
    ("ward_men", "Men's ward", 5, 12, -3, 9),
    ("bathing", "Bathing room", -12, -5, 9, 16),
    ("operating", "Operating room", 5, 12, 9, 13),
    ("sterile", "Sterilising room", 5, 12, 13, 16),
    ("back_hall", "Back hall", -5, 5, 12, 16),
]

CLINIC_UPPER = [
    ("dormitory", "Nurses' dormitory", -12, -3, -10, -1),
    ("quarters", "Dr Sok's quarters", -12, -3, -1, 12),
    ("corridor_u", "Upper corridor", -3, 3, -10, 12),
    ("matron", "Matron's office", 3, 12, -10, -3),
    ("shrine", "Shrine room", 3, 12, -3, 4),
    ("records", "Records room", 3, 12, 4, 12),
]

# Openings: (level, x, y, width, kind). The builder finds the wall the point lies on.
# kinds: door (panelled leaf, hung ajar), double, arch (no leaf), jammed (leaf shut,
# needs the crowbar), chained (opens from the far side only), broken (leaf hanging),
# counter (a hatch with a sill at 1 m), window (louvred, barred), breach (wall gone).
OPENINGS = [
    # Ground floor.
    ("g", 0, -10, 1.8, "double"),          # veranda -> reception
    ("g", -5, -6.5, 0.95, "door"),         # reception -> dispensary
    ("g", 5, -6.5, 0.95, "jammed"),        # reception -> consulting (crowbar)
    ("g", 0, -3, 1.8, "arch"),             # reception -> corridor
    ("g", -5, -1.5, 1.0, "door"),          # corridor -> women's ward
    ("g", 5, -1.5, 1.0, "door"),           # corridor -> men's ward
    ("g", 0, 0, 1.6, "counter"),           # corridor -> nurses' station hatch
    ("g", -1.2, 0, 0.8, "door"),           # station door
    ("g", -2, 6.5, 0.8, "door"),           # corridor -> linen store (hide)
    ("g", 2, 6.5, 1.0, "arch"),            # corridor -> stair hall
    ("g", -5, 6, 1.0, "door"),             # corridor -> women's ward (north door)
    ("g", 5, 6, 1.0, "broken"),            # corridor -> men's ward (north door)
    ("g", -5, 10.5, 0.9, "door"),          # corridor -> bathing room
    ("g", 5, 10.5, 1.2, "double"),         # corridor -> operating room
    ("g", -1.5, 12, 2.4, "arch"),          # corridor -> back hall
    ("g", 3, 12, 1.0, "door"),
    ("g", 8.5, 13, 0.9, "door"),           # operating -> sterilising
    ("g", 5, 14.5, 0.9, "chained"),        # back hall <- sterilising (opens from inside)
    ("g", -12, -1, 1.0, "door"),           # women's ward -> gallery -> annex
    ("g", 12, 2, 1.0, "tall"),             # men's ward -> side landing -> kitchen (steps up)
    ("g", 3.2, 16, 1.8, "pit"),            # back hall -> cellar ramp (under the floor)
    ("g", -3, 16, 1.0, "tall"),            # back hall -> pump house steps
    ("g", -12, 4.5, 2.2, "breach"),        # women's ward: the west wall stove in
    # Upper floor.
    ("u", 0, -10, 1.6, "double"),          # corridor -> front balcony
    ("u", -3, -6, 0.95, "door"),           # corridor -> dormitory
    ("u", -3, 8, 0.95, "door"),            # corridor -> Sok's quarters
    ("u", 3, -6.5, 0.95, "door"),          # corridor -> matron
    ("u", 3, 0.5, 0.95, "door"),           # corridor -> shrine
    ("u", 3, 8, 0.95, "jammed"),           # corridor -> records (crowbar)
    ("u", 7.5, 4, 0.9, "door"),            # shrine -> records
    ("u", -12, -5, 0.95, "door"),          # dormitory -> ritual veranda
    ("u", -12, 2.5, 0.95, "door"),         # quarters -> veranda (the escape)
    ("u", -7.5, -1, 0.9, "broken"),        # dormitory <-> quarters
]

# Locked doors the game opens, by (level or outbuilding, x, y).
DOOR_IDS = {
    ("g", 5, -6.5): "consulting",   # boarded from reception: the crowbar
    ("u", 3, 8): "records",         # boarded from the upper corridor: the crowbar
    ("g", 5, 14.5): "sterile",      # chained on the sterilising side: a shortcut back
    ("isolation", 18.5, 12): "isolation",  # padlocked outside: the crowbar on the hasp
}
# Where the crowbar lies: on the coffin in the dead house.
CROWBAR = (-17.2, -16.2, 0.8)

# Rooms whose windows are left closed (shutters shut); other outside walls get windows
# every 2.4 m clear of doors and corners.
NO_WINDOWS = {"linen", "station", "stairs", "back_hall"}

# The stair: from the stair hall's south end up to the north, against the east wall.
STAIR = dict(x0=0.15, x1=1.85, y0=4.2, y1=8.9, z0=GROUND, z1=UPPER)
STAIR_VOID = (0, 2, 4, 9)  # upper-floor opening over the stair

# Verandas: (id, x0, x1, y0, y1, z, roofed). The upper ones are balconies.
VERANDAS = [
    ("front", -12.5, 12.5, -12.6, -10, DRY, True),
    ("balcony", -12.5, 12.5, -12.6, -10, UPPER, True),
    ("ritual", -14.2, -12, -10, 4.6, UPPER, True),
    ("side_east", 12, 14.2, 0, 4, 0.05, False),
]

# The masonry pump house behind the clinic, on a brick plinth out of the water, and the
# cellar under it (chest-deep until the pump runs).
PUMP_HOUSE = dict(x0=-8, x1=8, y0=16.4, y1=28, floor=DRY, wall=3.4)  # clear of the clinic's back wall
CELLAR_ROOMS = [
    ("pump_room", "Pump room", -8, -1, 16.4, 22),
    ("coal", "Coal and oil store", -1, 8, 16.4, 22),
    ("vault", "Dr Sok's vault", -5, 5, 22, 27.6),
]
CELLAR_RAMP = dict(x0=2.2, x1=4.2, y0=12.6, y1=16.6, z0=GROUND, z1=CELLAR)  # 16 deg; 1.94 m headroom at the arch

# Outbuildings: (id, label, x0, x1, y0, y1, floor Z, wall height, rooms or None, roof).
OUTBUILDINGS = [
    ("annex", "Maternity annex", -26, -15, -8, 4, GROUND, 3.4, [
        ("delivery", "Delivery room", -26, -15, -2, 4),
        ("nursery", "Nursery", -26, -20.5, -8, -2),
        ("midwife", "Midwife's room", -20.5, -15, -8, -2),
    ], "gable_y"),
    ("kitchen", "Kitchen and laundry", 14.2, 21, -4, 6, 0.05, 2.8, [
        ("kitchen", "Kitchen", 14.2, 21, -4, 1.5),
        ("laundry", "Laundry", 14.2, 21, 1.5, 6),
    ], "gable_x"),
    ("isolation", "Isolation pavilion", 16, 26, 12, 22, -0.3, 3.0, [
        ("isolation", "Isolation ward", 16, 26, 12, 22),
    ], "gable_y"),
    ("dead_house", "Dead house", -23, -16, -17, -11, 0.3, 2.7, [
        ("dead_house", "Dead house", -23, -16, -17, -11),
    ], "gable_x"),
    ("latrine", "Latrine", 13.2, 15.2, -13.6, -11.4, 0.3, 2.2, [
        ("latrine", "Latrine", 13.2, 15.2, -13.6, -11.4),
    ], "lean"),
    ("generator_shed", "Generator shed", 8.5, 12.5, 18, 22, DRY, 2.6, [
        ("generator_shed", "Generator shed", 8.5, 12.5, 18, 22),
    ], "lean"),
]
OUT_OPENINGS = [
    ("annex", -15, -1, 1.0, "door"),            # gallery -> delivery room
    ("annex", -23, -2, 0.9, "door"),            # delivery -> nursery
    ("annex", -18, -2, 0.9, "broken"),          # delivery -> midwife
    ("annex", -20.5, -5, 0.8, "door"),          # nursery -> midwife
    ("annex", -17.5, -8, 0.9, "door"),          # midwife -> south walk (to the dead house)
    ("kitchen", 14.2, 2, 1.0, "door"),          # bridge -> laundry
    ("kitchen", 17.5, 1.5, 1.0, "arch"),
    ("kitchen", 19, 6, 0.9, "door"),            # laundry -> isolation walk
    ("isolation", 18.5, 12, 1.0, "padlocked"),
    ("dead_house", -16, -14, 1.6, "double"),
    ("dead_house", -17.5, -11, 0.9, "door"),
    ("latrine", 14.2, -11.4, 0.7, "door"),
    ("generator_shed", 8.5, 20, 1.2, "arch"),
]

# Walks between buildings: (id, points [(x, y, z)], width, kind). kind: plank (railed),
# rope (rope bridge, sags), broken (planks missing), gallery (roofed by the veranda).
WALKS = [
    ("landing_jetty", [(0, -18.5, DRY), (0, -12.6, DRY)], 3.0, "plank"),
    ("landing_west", [(-12.5, -12, DRY), (-15.5, -13, 0.45), (-16, -14, 0.3)], 1.4, "broken"),
    ("gallery", [(-12, -1, -0.1), (-15, -1, -0.1)], 2.0, "gallery"),
    ("annex_south", [(-17.5, -8, 0.0), (-17.5, -11, 0.3)], 1.2, "broken"),
    ("isolation_walk", [(19, 6, 0.05), (19, 9, 0.0), (18.5, 12, -0.3)], 1.2, "broken"),
    ("latrine_walk", [(12.5, -11.3, DRY), (14.2, -11.4, 0.3)], 1.0, "plank"),
    ("shed_walk", [(8, 20, DRY), (8.5, 20, DRY)], 1.4, "plank"),
]

# A drowned stupa and spirit house on a brick islet south-east, seen from the landing.
ISLET = dict(x=17.5, y=-16, r=2.4)
WATER_TOWER = dict(x=11, y=25.5, legs=1.4, tank_z=7.5, tank_r=1.3)

# The roof escape and the last stilt keep their places (village-layout.json).
LAST_STILT = (-22, 18, 5.5)

# Gameplay anchors moved into the new rooms: name -> (x, y, z) local.
ANCHORS = {
    "interact_fuse_reception": (-3.6, -8.4, 0.92),   # on the reception counter
    "interact_fuse_ward": (19.5, 15.5, 0.62),         # isolation pavilion (Pich leads here)
    "interact_fuse_attic": (-5.2, 7.0, 4.1),          # Sok's quarters
    "interact_seal_west": (-11.95, 4.5, 1.35),        # the stove-in west wall of the women's ward
    "interact_seal_east": (11.95, 5.0, 1.35),         # men's ward east window
    "interact_generator": (10.5, 20.0, 1.25),         # generator shed
    "interact_calendar_key": (4.7, -7.6, 1.2),        # the shelf on the reception's east wall
    "interact_note_admission": (3.0, -8.2, 1.05),     # reception register
    "interact_note_return": (-1.0, 13.2, 0.95),       # back hall table
    "interact_note_mother": (-21.0, 2.6, 0.62),       # delivery room
    "interact_note_calendar": (-4.5, 10.75, 4.14),    # Sok's desk
    "interact_stove": (-6.3, 7.0, 3.7),
}
