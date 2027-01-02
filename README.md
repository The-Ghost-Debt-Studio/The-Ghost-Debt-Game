<p align="center">
  <img src="docs/readme/banner.jpg" alt="The Ghost Debt (បំណុលខ្មោច) · Episode I: The House of Mourning" width="100%">
</p>

# The Ghost Debt (<span lang="km">បំណុលខ្មោច</span>)

> **A first-person horror game set in Cambodia, 1932.**
> It plays in the browser on WebGPU. An offline desktop edition for macOS and Windows is planned.

![Platform](https://img.shields.io/badge/Platform-Web_%7C_WebGPU-blue)
![Engine](https://img.shields.io/badge/Engine-Babylon.js-orange)
![Language](https://img.shields.io/badge/Language-TypeScript-3178c6)
![Genre](https://img.shields.io/badge/Genre-Horror-red)
![Code License](https://img.shields.io/badge/Code-MIT-lightgrey)
![Content](https://img.shields.io/badge/Content-All_rights_reserved-lightgrey)

**Play:** [the-ghost-debt.online](https://www.the-ghost-debt.online) · **Website:** [website.the-ghost-debt.online](https://website.the-ghost-debt.online)

## About

Sora, a 24-year-old illustrator in Phnom Penh, gets a letter from her grandmother: Uncle Sok broke a promise that Great-grandfather Chea made to the land's guardian spirit (_Neak Ta_) in 1910. Then Sok dies. Sora takes a taxi through the rain to the family house in Kampong Speu to keep watch over his funeral, and finds that the debt has not been paid, and that a woman in a white dress is still waiting by the brick well.

**Episode I · The House of Mourning** is the most complete part of the game. It runs from Sora's studio in Phnom Penh, along the rainy road to Kampong Speu, through a night at the house of mourning, to dawn.

<table>
<tr>
  <td width="50%"><img src="docs/readme/ep1-funeral.jpg" alt="Uncle Sok's funeral under the stilt house: his portrait in a flower wreath, candles, incense and offerings"></td>
  <td width="50%"><img src="docs/readme/ep1-taxi.jpg" alt="The taxi at night on the rainy road to Kampong Speu"></td>
</tr>
<tr>
  <td width="50%"><img src="docs/readme/ep1-studio.jpg" alt="Sora's drawing desk in her studio in Phnom Penh"></td>
  <td width="50%"><img src="docs/readme/ep1-lamp.jpg" alt="Sora holds a kerosene lamp at the locked gate of the family compound"></td>
</tr>
<tr>
  <td width="50%"><img src="docs/readme/ep1-village.jpg" alt="A village shop at night, Kampong Speu"></td>
  <td width="50%"><img src="docs/readme/ep2-pagoda.jpg" alt="Episode II: candlelit statues at the pagoda gate"></td>
</tr>
</table>

### In the game

- **A lamp that runs out.** Light the kerosene lamp with a limited supply of matches and keep it filled. Away from it, Sora's eyes adjust slowly to the dark: colour drains away and the darkest areas soften.
- **Puzzles from the house itself.** A hall clock, a gramophone cipher, combination padlocks and a trail of keepsakes lead to the name of the ghost by the well.
- **Encounters that follow you.** Hauntings start from what you do, not from timers. Some you have to hide from or slip past.
- **Things you can hold.** Sora's satchel holds items to turn over in 3D, and her notebook keeps the map, goals, notes, people and papers.
- **English and Khmer.** All text and subtitles are in both languages, with Khmer voice acting.
- **Saves.** Checkpoints are saved in the browser, and a save code can carry your progress to another browser.

### Episodes

| Episode                    | Setting                              | Status                                                     |
| -------------------------- | ------------------------------------ | ---------------------------------------------------------- |
| I · The House of Mourning  | Phnom Penh and Kampong Speu          | Playable from start to finish                              |
| II · The Whispering Pagoda | A forest pagoda during Pchum Ben     | In development; continues from a completed Episode I save  |
| III · The Drowned Village  | The floating clinic on the Tonle Sap | In development; continues from a completed Episode II save |

Episodes IV and V are written as design documents (see [Documentation](#-documentation)).

## 🖥️ System requirements

|         | Minimum                                                                                           | Recommended                                  | High-end                                     |
| ------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| GPU     | Integrated: Intel Iris Xe / AMD Radeon 680M / Apple M1 / Snapdragon X                             | NVIDIA RTX 2060 / AMD RX 5700 / Apple M1 Pro | NVIDIA RTX 3070 / AMD RX 6800 / Apple M2 Pro |
| Memory  | 8 GB                                                                                              | 16 GB                                        | 16–32 GB                                     |
| Quality | Low, up to 900p with dynamic resolution                                                           | Medium, 1080p at 60 fps                      | High or Ultra, 1440p at 60 fps               |
| Browser | WebGPU required: current Chrome or Edge; Safari on macOS 26+; Firefox on Windows or Apple Silicon |                                              |                                              |

The game picks a starting preset (Low, Medium, High or Ultra) from the graphics adapter and lowers the render resolution on the fly when a frame runs over budget. Laptops and desktops are the main target. Phones and tablets with WebGPU run with touch controls on the Low preset. Headphones are recommended. The reference test machine is a MacBook Pro M1 Pro.

## 🚀 Getting started

Requires [Node.js](https://nodejs.org) 20+ and a WebGPU browser. Before adding game assets under `public/assets/`, install [Git LFS](https://git-lfs.com) (`git lfs install`).

```bash
npm install
```

```bash
npm run dev
```

In development you can jump straight into a part of the game: `/?start=taxi`, `/?start=act1` (the village), `/?start=ep2` or `/?start=ep3`. Add `&quality=low|medium|high|ultra` to force a preset.

| Command             | What it does                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | Start the development server at http://localhost:5173                                                                                                |
| `npm run build`     | Type-check and build for production into `dist/`                                                                                                     |
| `npm test`          | Run the unit tests (Vitest)                                                                                                                          |
| `npm run typecheck` | Type-check only                                                                                                                                      |
| `npm run lint`      | Lint with ESLint                                                                                                                                     |
| `npm run check`     | Everything CI runs: type-check, lint, formatting, tests, build                                                                                       |
| `npm run format`    | Format the code with Prettier                                                                                                                        |
| `npm run export`    | Export every `.blend` in `art-source/blender/` to `art-export/` (needs [Blender](https://www.blender.org))                                           |
| `npm run assets`    | Optimise Blender exports from `art-export/` into `public/assets/` (needs [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4+) |
| `npm run credits`   | Regenerate [third-party credits](docs/production/credits.md) from the asset tracker                                                                  |
| `npm run docs`      | Rebuild the design PDFs from `docs/src/` (needs Google Chrome)                                                                                       |

**Source art.** The editable art under `art-source/` (Blender scenes, scans, textures, source audio, motion capture) is not in Git: it lives on the working machine and is backed up separately; only its notes, JSON and scripts are versioned. The game builds from `public/assets/` alone. Versions committed before November 29, 2026 remain in the history.

**Deploys.** Deployed on Cloudflare Workers (`wrangler.jsonc`, Worker `the-ghost-debt`) from the Vite production build (`npm ci`, `npm run build`, output `dist/`). Static assets (HTML, JS, CSS, WASM, fonts, vendor decoders, and `.webp` textures) are served by Cloudflare Workers Static Assets with `public/_headers`, while Git LFS binaries (`.glb`, `.ktx2`, `.ogg`, `.m4a`, including scenes over Cloudflare's 25 MiB static-asset limit) are excluded via `public/.assetsignore` and streamed from the `the-ghost-debt-assets` R2 bucket by `worker/index.ts`. Run `npm run sync-r2` after updating any LFS binary asset, and `npm run deploy` (or push to GitHub for Workers Builds) to deploy. CI runs separately in `.github/workflows/ci.yml`.

## 🗂️ Project structure

```
.
├── src/                 Game source code (TypeScript, Babylon.js) — see src/README.md
│   ├── main.ts          Boot: device check, engine, game start
│   ├── core/            Game, event bus, flags, area loading, physics
│   ├── player/          Controller, camera, hands, held lamp, telephone
│   ├── systems/         Interaction, inventory, lamp, upkeep, saves
│   ├── audio/           Audio engine, footsteps, dread score, shared sound banks
│   ├── render/          Engine, device check, quality presets, post-processing, dark vision, weather/
│   ├── shared/          Gameplay pieces several episodes use (relics, shadow figure, cinematics)
│   ├── ui/              Diegetic sketchbook, item inspection, HTML menus and notebook
│   ├── episodes/ep1/    The House of Mourning: prologue, taxi, village, acts 1–3, dawn
│   ├── episodes/ep2/    The Whispering Pagoda
│   ├── episodes/ep3/    The Drowned Village
│   ├── data/            Shared definitions and strings (en, km)
│   └── debug/           Performance overlay (F3) and dev screenshots
├── tests/               unit/ (Vitest), browser/ (dev harness pages), fixtures/
├── public/              Static files served as-is
│   ├── assets/          Optimised game assets (shared/, ui/, ep1/, ep2/, ep3/) — Git LFS
│   └── fonts/           Ubuntu, Big Shoulders, Chenla, Koulen and others, with licences
├── art-source/          Editable art: blender/, textures/, audio/ — kept out of Git (see Source art)
├── art-export/          Unoptimised Blender exports (not committed)
├── tools/               Asset, texture, audio, credits and docs build scripts
├── .github/workflows/   CI: type-check, lint, test, build on every push
└── docs/                Design documents (pdf/), their sources (src/), production notes, README images
```

Development notes for the later episodes: [Episode 2](docs/production/episode-2-implementation.md) and [Episode 3](docs/production/episode-3-implementation.md). Their scene review pages are `/tests/browser/pagoda.html` and `/tests/browser/drowned-village.html`.

## 📚 Documentation

| No. | Document                                                                                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------- |
| 00  | [Project Proposal](docs/pdf/00-Project-Proposal.pdf)                                                                   |
| 01  | [Episode 1 · The House of Mourning](docs/pdf/01-Episode-1-The-House-of-Mourning.pdf)                                   |
| 02  | [Episode 2 · The Whispering Pagoda](docs/pdf/02-Episode-2-The-Whispering-Pagoda.pdf)                                   |
| 03  | [Episode 3 · The Drowned Village](docs/pdf/03-Episode-3-The-Drowned-Village.pdf)                                       |
| 04  | [Episode 4 · The Rubber Plantation](docs/pdf/04-Episode-4-The-Rubber-Plantation.pdf)                                   |
| 05  | [Episode 5 · The Sunken Sanctuary](docs/pdf/05-Episode-5-The-Sunken-Sanctuary.pdf)                                     |
| 06  | [Development Plan](docs/pdf/06-Development-Plan.pdf)                                                                   |
| 07  | [Story Bible](docs/pdf/07-Story-Bible.pdf)                                                                             |
| 08  | [Episode 1 Beat Sheet and Level Layout](docs/pdf/08-Episode-1-Beat-Sheet-and-Level-Layout.pdf)                         |
| 09  | [Art Bible](docs/pdf/09-Art-Bible.pdf)                                                                                 |
| 10  | [Episode 1 Script and Text](docs/pdf/10-Episode-1-Script.pdf)                                                          |
| 11  | [Technical Design Document](docs/pdf/11-Technical-Design-Document.pdf)                                                 |
| 12  | [Controls and Interface](docs/pdf/12-Controls-and-Interface.pdf)                                                       |
| 13  | [Audio Design Document](docs/pdf/13-Audio-Design-Document.pdf)                                                         |
| 14  | [Cultural Guide and Glossary](docs/pdf/14-Cultural-Guide-and-Glossary.pdf)                                             |
| 15  | [Playtest Plan](docs/pdf/15-Playtest-Plan.pdf)                                                                         |
| 16  | [Desktop Edition Plan](docs/pdf/16-Desktop-Edition-Plan.pdf)                                                           |
| —   | [Asset tracker](docs/production/asset-tracker.csv) (spreadsheet) and [third-party credits](docs/production/credits.md) |

See [docs/README.md](docs/README.md) for the folder layout and how to rebuild the PDFs.

## ⚖️ License

- **Code** (`src/`, `tests/`, `tools/`, configuration): [MIT License](LICENSE).
- **Content** (story, characters, design documents, art, audio, branding): © 2026 Rithy Bondeth, all rights reserved. See [LICENSE-CONTENT.md](LICENSE-CONTENT.md).
- Fonts and third-party assets keep their own licences; see [credits](docs/production/credits.md).
