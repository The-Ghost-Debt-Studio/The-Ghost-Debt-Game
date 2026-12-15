# 🕯️ The Ghost Debt (បំណុលខ្មោច)

> **A 3D First-Person Atmospheric Survival Horror Game for the Web**  
> _Set in 1932 French-Colonial Cambodia_

![Platform](https://img.shields.io/badge/Platform-Web_Browser-blue)
![Graphics API](https://img.shields.io/badge/Graphics-WebGPU-green)
![Engine](https://img.shields.io/badge/Engine-Babylon.js-orange)
![Genre](https://img.shields.io/badge/Genre-Survival_Horror-red)
![Code License](https://img.shields.io/badge/Code-MIT-lightgrey)
![Content](https://img.shields.io/badge/Content-All_rights_reserved-lightgrey)

---

<!-- product-images:start -->

## Product preview

<p align="center">
  <img src="docs/product-images/hero.png" alt="The Ghost Debt — A first-person survival horror game set in rural Cambodia, 1932." width="100%">
</p>

<table>
<tr>
  <td width="33%"><img src="docs/product-images/feature-01.png" alt="Step into the unknown. — The Ghost Debt brings an atmospheric 3D world to a WebGPU browser." width="100%"></td>
  <td width="33%"><img src="docs/product-images/feature-02.png" alt="Your inventory lives in the world. — Maps, notes, and supplies belong in Sora’s satchel and sketchbook." width="100%"></td>
  <td width="33%"><img src="docs/product-images/feature-03.png" alt="Make every resource count. — Stealth and limited supplies shape how you move through the dark." width="100%"></td>
</tr>
</table>

<!-- product-images:end -->

## 📌 About The Project

**The Ghost Debt** is an episodic 3D first-person survival horror game running directly in modern web browsers without installation. Step into the shoes of **Sora**, a 24-year-old illustrator from Phnom Penh, as she returns to rural Cambodia to break an ancient ancestral debt tied to a land guardian spirit (_Neak Ta_).

### 🎮 Core Features

- **Zero Installation:** Play in Chrome, Edge, Safari or Firefox via **WebGPU**, scaling from integrated-graphics laptops (Low) up to gaming PCs (Ultra).
- **Diegetic 3D UI:** No screen HUD. Manage maps, notes, and inventory through Sora's physical 3D satchel and sketchbook.
- **Stealth & Cultural Taboos:** Dodge supernatural entities using spatial audio, visual cones, and traditional cultural rules.
- **Resource Management:** Balance kerosene oil levels, match supplies, and lamp shutter controls to survive the dark.
- **Cross-Episode Persistence:** Save game states locally using native browser `IndexedDB` and portable save codes.

## 🖥️ System Requirements

|         | Minimum                                                                                           | Recommended                                  | High-end                                     |
| ------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| GPU     | Integrated: Intel Iris Xe / AMD Radeon 680M / Apple M1 / Snapdragon X                             | NVIDIA RTX 2060 / AMD RX 5700 / Apple M1 Pro | NVIDIA RTX 3070 / AMD RX 6800 / Apple M2 Pro |
| Memory  | 8 GB                                                                                              | 16 GB                                        | 16–32 GB                                     |
| Quality | Low, up to 900p with dynamic resolution                                                           | Medium, 1080p at 60 fps                      | High or Ultra, 1440p at 60 fps               |
| Browser | WebGPU required: current Chrome or Edge; Safari on macOS 26+; Firefox on Windows or Apple Silicon |                                              |                                              |

The game picks a starting preset from the graphics adapter and lowers the render resolution on the fly when a frame runs over budget. Any laptop or desktop with WebGPU can play; phones and tablets (including iPad) are not supported in Episode 1. The reference test machine is a MacBook Pro M1 Pro.

## 🚀 Getting Started

Requires [Node.js](https://nodejs.org) 20+ and a WebGPU browser. Before adding game assets under `public/assets/`, install [Git LFS](https://git-lfs.com) (`git lfs install`).

**Source art.** The editable art under `art-source/` (Blender scenes, scans, textures, source audio, motion capture) is not in Git: it lives on the working machine and is backed up separately; only its notes, JSON and scripts are versioned. The game builds from `public/assets/` alone. Versions committed before November 29, 2026 remain in the history.

```bash
npm install
```

```bash
npm run dev
```

| Command             | What it does                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | Start the development server at http://localhost:5173                                                                                                |
| `npm run build`     | Type-check and build for production into `dist/`                                                                                                     |
| `npm test`          | Run the unit tests                                                                                                                                   |
| `npm run typecheck` | Type-check only                                                                                                                                      |
| `npm run lint`      | Lint with ESLint                                                                                                                                     |
| `npm run check`     | Everything CI runs: type-check, lint, formatting, tests, build                                                                                       |
| `npm run format`    | Format the code with Prettier                                                                                                                        |
| `npm run export`    | Export every `.blend` in `art-source/blender/` to `art-export/` (needs [Blender](https://www.blender.org))                                           |
| `npm run assets`    | Optimise Blender exports from `art-export/` into `public/assets/` (needs [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4+) |
| `npm run docs`      | Rebuild the design PDFs from `docs/src/` (needs Google Chrome)                                                                                       |

**Deploys.** Vercel's GitHub integration deploys this repository to [the-ghost-debt](https://vercel.com/benx-s-projects-72303b5d/the-ghost-debt) in **Benx's projects**. `main` is the production branch; other branches and pull requests use Vercel preview deployments. The production address is [the-ghost-debt.vercel.app](https://the-ghost-debt.vercel.app). CI continues to run independently in `.github/workflows/ci.yml`; deployments are handled by Vercel, without a GitHub Actions deployment token. Redeploy from the project's Deployments tab in Vercel.

`vercel.json` defines the Vite build (`npm run build`), dependency installation (`npm ci`), output directory (`dist/`), and the redirect from the old custom domain. Keep **Git LFS support enabled** in the Vercel project's Git settings so models, textures and audio are checked out as real files. Custom domains must be attached to the Vercel project and their DNS pointed to Vercel before they can serve or redirect traffic. Local Vercel linking is stored in `.vercel/` and is not committed.

## 🗂️ Project Structure

```
.
├── src/                 Game source code (TypeScript, Babylon.js) — see src/README.md
│   ├── main.ts          Boot: device check, engine, game start
│   ├── core/            Game, event bus, flags, area loading, physics
│   ├── player/          Controller, camera, hands, held lamp
│   ├── systems/         Interaction, inventory, lamp, upkeep, saves
│   ├── audio/           Audio engine, dread score, shared sound banks (sounds/)
│   ├── render/          Engine, device check, quality presets, post-processing, weather/
│   ├── shared/          Gameplay pieces several episodes use (relics, shadow figure, cinematics)
│   ├── ui/              Diegetic sketchbook, HTML menus and notebook
│   ├── episodes/ep1/    The Ghost Debt: prologue, taxi, acts 1–3, dawn
│   ├── episodes/ep2/    The Whispering Pagoda
│   ├── episodes/ep3/    The Drowned Village
│   ├── data/            Shared definitions and strings (en, km)
│   ├── debug/           Performance overlay (F3) and dev screenshots
│   └── spikes/          Phase 1 S4 listening test (?spike=s4)
├── tests/               unit/ (Vitest), browser/ (dev harness pages), fixtures/
├── public/              Static files served as-is
│   ├── assets/          Optimised game assets (shared/, ep1/, ep2/, ep3/) — Git LFS
│   └── fonts/           Ubuntu, Chenla, Koulen and others, with licences
├── art-source/          Editable art: blender/, textures/, audio/ — kept out of Git (see Source art)
├── art-export/          Unoptimised Blender exports (not committed)
├── tools/               export-blends.mjs, build-assets.mjs, vendor-decoders.mjs, build-docs.sh
├── .github/workflows/   CI: type-check, lint, test, build on every push
└── docs/                Design documents (pdf/), their sources (src/) and production tracking
```

Episode 2 includes the pagoda story, animated cinematics, English subtitles, aged Chea hands and tuned stealth/escape encounters. Continue from Episode 1’s credits, or open `/?episode=2` with a completed Episode 1 save. For an isolated scene review and scripted journey test, open `/tests/browser/pagoda.html` in development. See [Episode 2 implementation and verification](docs/production/episode-2-implementation.md).

Episode 3, **The Drowned Village**, continues from Episode 2’s credits into the floating market and flooded Tonle Sap clinic. It includes the guided rowboat crossing, aquatic stealth and warmth, window repairs, drainage pump, Khmer-numbered safe, playable Sok memory, Kanha/Pich choice and rooftop escape. In development, use `/?start=ep3&profile=ep3-play` for isolated play or `/tests/browser/drowned-village.html` for scene, story and physical-route review. Production entry at `/?episode=3` requires Episode 2 completion. See [Episode 3 implementation and review](docs/production/episode-3-implementation.md).

## 📚 Documentation

| No. | Document                                                                                       |
| --- | ---------------------------------------------------------------------------------------------- |
| 00  | [Project Proposal](docs/pdf/00-Project-Proposal.pdf)                                           |
| 01  | [Episode 1 · The House of Mourning](docs/pdf/01-Episode-1-The-House-of-Mourning.pdf)           |
| 02  | [Episode 2 · The Whispering Pagoda](docs/pdf/02-Episode-2-The-Whispering-Pagoda.pdf)           |
| 03  | [Episode 3 · The Drowned Village](docs/pdf/03-Episode-3-The-Drowned-Village.pdf)               |
| 04  | [Episode 4 · The Rubber Plantation](docs/pdf/04-Episode-4-The-Rubber-Plantation.pdf)           |
| 05  | [Episode 5 · The Sunken Sanctuary](docs/pdf/05-Episode-5-The-Sunken-Sanctuary.pdf)             |
| 06  | [Development Plan](docs/pdf/06-Development-Plan.pdf)                                           |
| 07  | [Story Bible](docs/pdf/07-Story-Bible.pdf)                                                     |
| 08  | [Episode 1 Beat Sheet and Level Layout](docs/pdf/08-Episode-1-Beat-Sheet-and-Level-Layout.pdf) |
| 09  | [Art Bible](docs/pdf/09-Art-Bible.pdf)                                                         |
| 10  | [Episode 1 Script and Text](docs/pdf/10-Episode-1-Script.pdf)                                  |
| 11  | [Technical Design Document](docs/pdf/11-Technical-Design-Document.pdf)                         |
| 12  | [Controls and Interface](docs/pdf/12-Controls-and-Interface.pdf)                               |
| 13  | [Audio Design Document](docs/pdf/13-Audio-Design-Document.pdf)                                 |
| 14  | [Cultural Guide and Glossary](docs/pdf/14-Cultural-Guide-and-Glossary.pdf)                     |
| 15  | [Playtest Plan](docs/pdf/15-Playtest-Plan.pdf)                                                 |
| —   | [Asset tracker](docs/production/asset-tracker.csv) (spreadsheet)                               |

See [docs/README.md](docs/README.md) for the folder layout and how to rebuild the PDFs.

## ⚖️ License

- **Code** (`src/`, `tests/`, `tools/`, configuration): [MIT License](LICENSE).
- **Content** (story, characters, design documents, art, audio, branding): © 2026 Rithy Bondeth, all rights reserved. See [LICENSE-CONTENT.md](LICENSE-CONTENT.md).
- Fonts and third-party assets keep their own licences.
