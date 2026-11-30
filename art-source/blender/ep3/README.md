# Episode 3 · The Drowned Village

`ep3_area_village.blend` is the editable, metre-scale production environment.
The scene uses the Episode 1 material library and Episode 2 MakeHuman anatomy,
clothing and first-person hand assets. Their existing CC0 source credits apply.
The lake shaders, teal plaster, corrosion, micro-normal maps and scenery are
original procedural work. No reference photograph is shipped as a texture.

The realism revision uses the shared CC0 scanned iron bed frames, furniture,
oil lamps and household props, together with original shaped bedding, gathered
muslin, medical dressing, joinery, flood damage and boat construction. Separate
base color, tangent-normal and ORM maps are in `textures/ep3/realism`.

The floating market and abandoned clinic share one streamed area, with separate
day/storm lighting. The scene includes the market, boats and raft, clinic wards,
raised dry routes, doctor’s quarters and stove, diesel pump, cellar, safe,
purification veranda and the three connected roof bridges to the last stilt.

Rebuild from the repository root:

```sh
python3 tools/ep3/fetch-character-source.py
blender -b --factory-startup -P tools/ep3/build-village.py
npm run export -- ep3
npm run assets -- ep3
node tools/ep3/finish-village.mjs
```

To refresh this detail layer on the existing scene, use
`blender -b art-source/blender/ep3/ep3_area_village.blend -P tools/ep3/rebuild-realism.py`,
then repeat export and asset optimization. The full builder includes the same
detail pass. See `docs/production/episode-3-realism.md` for art direction and
reference sources.

`src/episodes/ep3/data/village-layout.json` supplies gameplay coordinates to both
Blender and the game. Builder helpers convert X/Y-up/Z into Blender coordinates;
the authored axes root compensates the same Babylon glTF import convention as
the pagoda. Do not mirror the exported area again. Lettering has its own reflected
local X to read correctly from its intended approach; the finishing tool is
idempotent and handles older exports.

`col_` geometry defines Havok footing and walls. `interact_` roots retain the
production interaction targets, `light_flame_` markers place fixed safe lamps,
and the named `kanha`, `pich`, `npc_`, `collapse_beam_` and repair meshes stay out
of static batching so their authored parts can move. Thin roofing, ramp boards
and curtains render on both sides. Font curves are converted into mesh lettering
before export.

The runtime adds GPU water, weather, the rowboat, worked safe dials, first-person
equipment and memory tools. Water deliberately leaves openings under the wards
and cellar so the pump can expose the lower floor.

The composition layer is in `tools/ep3/cinematic_scene.py` and is included in the
same rebuild. The CC0 cloud environment is recorded in `sky-source.json`. See
`docs/production/episode-3-composition.md` for rendering details and author credits.
Blender sources save with lossless file compression.

The forest/contact/anatomy revision is documented in
`docs/production/episode-3-dread-revision.md`. `human_anatomy.py` reconstructs all
nine actors with fitted eyes, including child-specific MakeHuman targets for
Pich. `human_finish.py` adds loose clothing, hair and blinking. `dread_scene.py`
plants the measured forest, dresses the market and checks prop/boat contact.

## Clinic compound redesign (November 2026)

The old open-deck clinic is replaced by an enclosed two-storey French-Khmer clinic on
piles with a corridor ring round the nurses' station, a maternity annex reached by a
gallery, a masonry pump house over an enclosed cellar, and six outbuildings (kitchen and
laundry, isolation pavilion, dead house, latrine, generator shed, water tower), joined by
plank and broken walks. One plan, `tools/ep3/clinic/plan.py`, drives the build, the plan
drawing (`python3 tools/ep3/clinic/plan_svg.py out.svg`) and the gameplay anchors.

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-clinic.py -- /tmp/ep3_clinic.blend
blender -b art-source/blender/ep3/ep3_area_village.blend --python-exit-code 1 \
    -P tools/ep3/rebuild-clinic.py -- /tmp/ep3_clinic.blend
npm run export -- ep3 && npm run assets -- ep3 && node tools/ep3/finish-village.mjs
```

The first step builds the compound into an empty scene (the kit's per-part scene
refreshes are skipped there; about four minutes). The second removes the old clinic
from the area by footprint (keeping the forest, boats, people, roof escape, ritual set
and every `interact_` object), appends the compound under `village_axes`, moves the
gameplay objects into their new rooms, seats every prop on its surface and writes the
fuse and leak positions to `village-layout.json`. Run it on the area as committed
(the ritual set and Sora's boat move once; the area records it in `ep3_clinic_v2`).

Generated textures (weatherboards, ward walls with flood tide lines, ceilings, doors,
shutters, corrugated rust, pump-house plaster and brick, ledger spines) are written to
`art-source/textures/ep3/clinic`. `flood_float_*` meshes ride the clinic's flood in the
game; `patch_<leak>_<n>` planks appear when a leak is sealed. The runtime footprints
(flooded main block, cellar, ramp pit, roofs) are `CLINIC` in
`src/episodes/ep3/data/village.ts`.

## Floating market redesign (November 2026)

The market becomes a floating village on bamboo rafts: a plank street running north to a
tiled sala, shop houses either side (noodle shop, tea shop, Chinese herbalist, rice and
dry goods, potter, open fish market and drying racks, barber and tailor, boat builder),
an alley across to the back rafts (laundry, pig pens, net-mender's shed, a family home,
the spirit-house raft, a house the last flood half sank) and Pa Lok's raft by the open
lake. The crossing gets storm-lantern poles, a capsized sampan, a fish fence and a
drowned spirit house. Plan: `tools/ep3/market/market_plan.py`.

```sh
blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-market.py -- /tmp/ep3_market.blend
blender -b art-source/blender/ep3/ep3_area_village.blend --python-exit-code 1 \
    -P tools/ep3/rebuild-market.py -- /tmp/ep3_market.blend
```

Run it after the clinic rebuild. It keeps the nine people, the six moored boats (moved
whole to their moorings) and Pa Lok's lamp on its stool, and can be run again on its own
output. The game reads the market roofs (rain shelter) from `MARKET` in
`src/episodes/ep3/data/village.ts`.
