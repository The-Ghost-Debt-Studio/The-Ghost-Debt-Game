# tools

Asset-generation, audio-mastering, Blender-export, and build scripts for **The Ghost Debt**.

## Core npm pipelines (`package.json`)

| Script                                  | Command                   | Purpose                                                                               |
| --------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------- |
| `vendor-decoders.mjs`                   | `npm run vendor`          | Copies Babylon KTX2/Meshopt/Draco decoders into `public/vendor/`                      |
| `export-blends.mjs` / `export-blend.py` | `npm run export`          | Exports `.blend` source scenes from `art-source/` to `art-export/`                    |
| `optimize-assets.mjs`                   | `npm run optimize-assets` | Runs Meshopt/KTX2 optimization into `public/assets/`                                  |
| `build-assets.mjs`                      | `npm run assets`          | Full export + optimization asset pipeline                                             |
| `fetch-library.mjs`                     | `npm run fetch-library`   | Downloads CC0 Poly Haven material scans listed in `art-source/library/polyhaven.json` |
| `drawings/render.mjs`                   | `npm run drawings`        | Renders sketchbook / journal artwork                                                  |
| `credits.mjs`                           | `npm run credits`         | Regenerates asset attribution credits                                                 |
| `build-docs.sh`                         | `npm run docs`            | Builds HTML/PDF project documentation                                                 |

## Episode 1 PBR texture & UI generators (root `tools/`)

- **Prop & environment textures:** `build-chanthou-puzzle-textures.mjs`, `build-prop-redesign-textures.mjs`, `build-ruin-offering-textures.mjs`, `build-puzzle-props-textures.mjs`, `build-haunt-props-textures.mjs`, `build-realistic-papers.mjs`, `build-realistic-props-textures.mjs`, `build-round6-textures.mjs`, `build-round7-textures.mjs`, `build-village-taxi-brands.mjs`, `build-studio-brands.mjs`, `build-village-detail-textures.mjs`, `build-village-props-textures.mjs`, `build-shop-detail-textures.mjs`, `build-altar-textures.mjs`, `build-funeral-textures.mjs`, `build-jar-textures.mjs`, `build-shrine-textures.mjs`, `build-chanthou-clues.mjs`
- **3D UI / icon bakes:** `bake-satchel-icons.mjs`, `bake-barrel-lock.mjs`, `bake-hall-clock.mjs`, `bake-in-chrome.mjs`, `process-sketchbook-art.mjs`, `render-sketchbook-dossiers.py`
- **Shared utilities:** `texture-loom.mjs`, `replace-glb-image.mjs`, `build-moto-model.mjs`

## Subfolders

| Folder        | Contents                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `audio/`      | Khmer TTS voice synthesis (`make-ep1-village-voice.py`), subtitle sync (`sync-village-dialogue.mjs`), and Foley/SFX mastering scripts |
| `areas/`      | Blender scene-generation and patch scripts for Episode 1 Village & Studio                                                             |
| `characters/` | Blender character/ghost rigging, hair-card, and photoreal shading scripts                                                             |
| `travel/`     | Episode 1 taxi cabin & roadside scene scripts                                                                                         |
| `drawings/`   | Procedural sketchbook & journal drawing scripts                                                                                       |
| `ep2/`        | Episode 2 (Whispering Pagoda) Blender & asset scripts                                                                                 |
| `ep3/`        | Episode 3 (Drowned Village) Blender & asset scripts                                                                                   |
| `ui/`         | Welcome screen rendering & video encoding                                                                                             |
