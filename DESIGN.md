# The Ghost Debt — screen text

The screen interface extends the approved “Listen closely” entry screen. Its job is to stay quiet during play and remain readable over rain, darkness and lamplight. The title artwork and 1932 Cambodian setting remain the visual authority.

The implementation lives in `src/ui/html/design-system.css`, imported by `base.css`. Component styles consume its `--ui-*` variables. Use these tokens instead of introducing another palette, font, button treatment or spacing scale.

## Typography roles

| Role     | Token           | Use                                             |
| -------- | --------------- | ----------------------------------------------- |
| Display  | `--ui-display`  | Entry, episode titles, death/retry cards        |
| Heading  | `--ui-heading`  | Dialogs, satchel, document and notebook titles  |
| Section  | `--ui-section`  | Headings within notebook content                |
| Reading  | `--ui-reading`  | Documents and supporting story text             |
| Body     | `--ui-body`     | Gameplay instructions, settings, objectives     |
| Subtitle | `--ui-subtitle` | Spoken dialogue; speaker name uses caption size |
| Hint     | `--ui-hint`     | Hints, warnings and meters during play          |
| Small    | `--ui-small`    | Buttons and secondary notes                     |
| Caption  | `--ui-caption`  | Page counts, save status, metadata              |

`--ui-font-display` uses the approved Georgia serif with a Chenla fallback for Khmer. `--ui-font-body` uses locally bundled Ubuntu and Chenla (Khmer; the family is named "Khmer Text" in CSS, and has one weight). Regular, medium and bold Ubuntu fonts use swap loading. No additional fonts or network requests are needed. Use balanced headings and roughly 60–65-character reading measures. Reading panels use 1.65 line height; dialogue uses 1.5. Keep Khmer title lines spacious. Khmer running text uses 1.9 line height (`--ui-leading`), set for every multi-line block by one list in `design-system.css`.

Patrick Hand and Freehand are reserved for Sora’s physical, canvas-rendered sketchbook. The optional “Read clearly” panel uses the screen system.

## Lamp Smoke

The in-game interface is called Lamp Smoke: words lie straight on the night, over a soft dark patch with no box, border or straight edge. The room stays visible behind everything.

Bone `--ui-text` is for words, `--ui-quiet` for what matters less, ochre `--ui-ochre` for names, keys and places. `--ui-warning` words over dark red smoke mean danger. The chosen thing glows like an ember: a red gradient that fades out on both sides. Every piece of text over the world carries `--ui-smoke-shadow`. Secondary copy must stay readable instead of being faded with opacity.

One shared rule in `design-system.css` draws the smoke behind a surface with a `::before`. Set `--smoke-x` and `--smoke-y` for how far it reaches, `--smoke` for its strength and `--smoke-rgb` for its colour; do not add another background. Two player settings act on all of it (`textSettings.ts`): text size (Small, Medium, Large) scales the root font size, so use `rem` and `em`, and smoke behind words (Off, Soft, Solid) scales `--smoke`. Check new screens at Large with Solid, and at Small with Off.

Titles use Big Shoulders in capitals, with Koulen and no letter-spacing for Khmer. The welcome and loading screens keep their own artwork and share the tokens. Avoid hardcoded green or cool-black backgrounds.

Paper stays paper. Transcripts, the notebook reader and ending documents use `--ui-paper` with `--ui-ink`, `--ui-paper-muted` and `--ui-paper-accent`; the shared rules remap control tokens locally so the same button pattern works on it.

## Things worked by hand

A puzzle object is an object, not a form. The gate's barrel lock and the hall's pendulum clock are held close in a small scene of their own that the game draws in place of the world (`Game.showCloseUp`, `CloseUpStage.ts`): one lamp low on the left, a little moonlight, teak behind. One builder makes both the thing in its place and the thing held close (`BarrelLock.ts`, `HallClock.ts`), so they are always the same; their engraving and dials are baked by `tools/bake-barrel-lock.mjs` and `tools/bake-hall-clock.mjs`.

Each has a screen for the words, the pointer and the keys (`GateLockScreen.ts`, `HallClockScreen.ts`). Everything that can be dragged can also be done with the keyboard and with buttons. The view never shakes or tilts, Escape always steps back, reduced motion stills the swing and the flicker, and the object keeps the state Sora left it in.

## Controls and placement

All standard actions share a 44px minimum height, visible keyboard focus and restrained hover/pressed feedback. In play they have no border; on paper and on the welcome screen they keep a fine one. `setControlText()` renders control names as `<kbd>` elements while preserving the localized label and accessible text. Use it for hints and action labels, not prose quotations.

Dialogue is bottom centre over smoke, with the speaker’s name in the line in its own colour. It never hides words with a line clamp. Existing timed subtitle chunking and cancellation remain unchanged. Control hints sit above dialogue. Stealth guidance sits near the top to avoid colliding with either. Save status sits at the top right. Layouts respect viewport gutters and safe-area insets, and panels scroll when content exceeds available height.

Use `--ui-space-*` for repeated spacing, `--ui-safe-*` for screen edges and named `--ui-z-*` layers. Do not place a permanent dashboard over gameplay. Developer performance and verification overlays are outside this system.

Document dialogs use a centred paper panel over `--ui-backdrop`. The reading area scrolls independently so the footer stays visible. Preserve paragraph breaks, use the paper accent for Next/Finish, and keep supporting actions quiet. Hide pagination for single-page notes; disable Previous on the first page of longer documents. Keyboard focus skips unavailable actions and includes the reading area when it overflows.

The notebook and ending panels use the same paper treatment as document dialogs. All use `--ui-panel-padding` and `--ui-backdrop` for modal dimming. Their content scrolls independently of the action row, including at short landscape heights. Use `ui-button ui-button-primary` for the main action; its colors automatically follow the enclosing dark or paper surface. Notebook section selection uses that same accent treatment. Supporting actions use standard buttons. Keep focus within dialogs and allow keyboard scrolling of overflowing content; Escape closes dismissible readers and menu dialogs, while ending choices retain their required story actions.

Requirements, loading errors and rendering warnings share the dark panel styling and readable overflow. The satchel and ordinary story cards use the shared primary action. The listening threshold and title menu retain their authored presentation; they are not standard dialog variants. Maps and physical sketchbook illustrations retain their own drawing colors.

## Motion and accessibility

Use `--ui-motion-fast` for controls and `--ui-motion-fade` for brief departures. Animate transforms and opacity, not layout dimensions. Reduced-motion preferences zero these shared durations; the entry gate also skips its departure delay. Black scene fades remain black for story transitions.

Focus, text selection and scrollbars belong to the palette. Use tabular numerals for page counts. Preserve existing keyboard bindings, localization, dialogue timing and save behavior.

## Review

Open `/tests/browser/text-system.html` during development. It uses production components without graphics initialization or writes to player saves. Views cover gameplay, stealth, story titles, the satchel, transcripts, notebook, ending, caught text, entry, main menu, requirements and load errors. Add `&clean` for captures without the fixture navigation. The background is title artwork used only to demonstrate contrast; it is not a gameplay screenshot.

Use `?view=document&note=arrival&clean` to review Mak Yey’s actual note, including the single-page controls and long-text layout. The default document sample has two pages for checking navigation and disabled states.

Use `?view=menu&saved&clean` for the new-game confirmation with a simulated saved game. The menu preview supplies an in-memory save reader, so it never reads or replaces player saves. Settings, How to play and Credits open from the menu. Ending variants use `view=ending`, `view=map`, `view=summary` and `view=choice`; `view=stall` previews the rendering warning. Review at desktop, 320 × 568, and 844 × 390, checking that actions stay visible, text remains scrollable, keyboard focus stays inside, and controls retain their 44px minimum height.
