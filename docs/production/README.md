# Production tracking

Working files used day to day during production. Open the CSV in Excel, Numbers or Google Sheets (File → Import).

## asset-tracker.csv

Every asset needed for Episode 1: 50 visual assets, 38 sounds and 7 music cues, pre-filled from the Art Bible, the Beat Sheet and the Audio Design Document. Two early Episode 3 rows (Pich) are included for planning.

| Column | How to use it |
|---|---|
| ID | `V1-###` visual, `S1-###` sound, `M1-##` music. Never reuse an ID. |
| Source | `C` custom (Blender), `L` library, `K` kitbash, `R` record yourself, `D` designed sound, `M` musicians |
| Priority | Critical / High / Medium / Low. Critical and High are needed for the greybox or core experience. |
| Status | `Not started` → `In progress` → `Review` → `Done`. Use `Blocked` with a note when waiting on someone. |
| Budget | Triangle or size budget from the Art Bible |
| Library / URL, Author, Licence, Credit required | **Fill these in for every third-party asset the moment you download it.** This column becomes the game's credits list. |

Rules:
- One row per asset; add rows as new assets appear.
- An asset is `Done` only when it passes the Art Bible approval checklist (section 12) and its licence is recorded.
- Before release, every row with a library source must have a licence and author.

## credits.md

Generated from the tracker by `npm run credits`: every third-party asset in use, grouped by author and licence, plus the software packages and a list of release blockers (assets in use whose licence is missing, unknown or unclear, or whose notes say `RELEASE BLOCKER`). Run it after editing the tracker; `npm run credits -- --strict` exits with an error while any blocker remains, for the release check.

## khmer-strings-review.csv

Every interface string with its Khmer draft (`src/data/strings/km.json`), for a native speaker to review. The draft was written by AI from the Cultural Guide's glossary; nothing in it is approved. Fill in the reviewer columns, then copy corrections into `km.json` and set Status to `Approved`. Since 30 November 2026 Khmer ships to players as a draft (the Language setting says the translation awaits review): the Language setting (title screen Settings and the pause menu's Settings) or `?lang=km` switches to it, and anything missing falls back to English. To take it out of a release, set `KHMER_AVAILABLE` to false in `src/data/strings/index.ts`. Recorded Khmer voice lines are separate and unchanged. Every screen, menu, dialog, hint and objective is in the tables (540 strings, all Draft). Story text is not yet: dialogue and subtitles, documents and letters, sketchbook pages, satchel item names and notes, and the village puzzle clues still live in each episode's `data/` and code. The Khmer logo (`public/assets/ui/welcome-title-km.webp`, from `art-source/ui/welcome/logo-km.html`) shows wherever the logo does when the game is in Khmer; check its wording with the advisor too.
