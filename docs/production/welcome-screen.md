# Welcome screen and title identity

The welcome screen plays like a 1990s horror-game title over a VHS tape: Sora's studio at night, seen from the hall doorway, rendered in Blender Cycles from the game's own studio scene, under a stencilled marquee logo, a red-bar menu and a camcorder's on-screen display. It was redesigned on 30 November 2026 (Home Sweet Home's posters and title screen as mood references only); the earlier ritual-hall title, its Neak Ta haunt, painted brush lettering and synthesised chant are retired. Everything on it is original to The Ghost Debt.

## Logo

The official logo since 30 November 2026: “THE” over “GHOST” in bone and “DEBT” in red, set in Big Shoulders Display (900), with the Khmer title បំណុលខ្មោច in Koulen on a red badge beneath, all worn by an SVG filter (displaced edges, specks and bare patches). Source: `art-source/ui/welcome/logo.html`, rendered with Chrome at 2× (the command is in its header) to `logo-raw.png`.

- `public/assets/ui/welcome-title.webp`: the logo, 1100 px wide with alpha. It heads the welcome screen, the listening screen, the pause menu, the Credits dialog and the end credits.
- Icons (`art-source/ui/welcome/icon.html`, a lighter wear so the letters hold when small): GHOST over DEBT for the browser tab (`public/favicon.png`, 32 px) and the Khmer title, បំណុល in red over ខ្មោច in bone, for the home screen (`public/apple-touch-icon.png`, 180 px). Check the Khmer with the advisor.

The fonts' sources and SIL OFL licences are in `art-source/fonts/`; Big Shoulders Display also ships in `public/fonts/` for the menu.

## Scene assets

`tools/ui/render-welcome-studio.py` renders the studio from one camera and seed (`EYE (3.9, 4.9, 1.55)`, looking at `(0.6, 1.4, 0.95)`, 24 mm), AgX:

- `room`: the room as the level lights it (wall sconce over the desk, the green banker's lamp).
- `dim`: the same with the lamps browned out (lights at 12 %, bulb emission at 15 %), for the sconce's stutter.
- `sweep`: only a car's headlights passing in the street below, shining up through the balcony doors and dragging the panes' shapes across the ceiling and walls, everything else black: 72 frames, 3 s at 24 fps, added over the room.

`tools/ui/encode-welcome.mjs` turns the sources in `art-source/ui/welcome/` (kept out of Git) into `public/assets/ui/welcome-room.webp` and `welcome-dim.webp` (1920×1080, WebP 86), `welcome-sweep.mp4` (1280×720 H.264 CRF 18, BT.709 tagged, about 0.5 MB: indistinguishable from the frames under the grade), the logo and the icons.

Rebuild from the repository root (the .blend is never saved):

```sh
B=art-source/blender/ep1/ep1_area_studio.blend
W=art-source/ui/welcome
blender -b $B -P tools/ui/render-welcome-studio.py -- $W/room.png room
blender -b $B -P tools/ui/render-welcome-studio.py -- $W/dim.png dim
blender -b $B -P tools/ui/render-welcome-studio.py -- $W/sweep sweep 1280
# logo-raw.png and icon-raw.png: see the headers of logo.html and icon.html
node tools/ui/encode-welcome.mjs
```

The listening screen reuses `welcome-room.webp`. The earlier title's ritual-hall renders, painted lettering and their tools were retired with it (in Git history before 30 November 2026).

## The tape

`src/ui/html/welcomeTape.ts` and `welcome.css`:

- The render sits at its cover crop and creeps in over 90 s, drifting like a hand-held camcorder (slow layered sways of a few pixels and a hair of roll).
- The picture is graded faded and warm (brightness .72, saturation .8, contrast 1.12, sepia .14, a half-pixel blur) and split into a red copy and a cyan copy 2.5 px apart, the VHS colour bleed.
- The sconce stutters every 4–12 s: a few quick dips toward the dim plate.
- Every 16–26 s (first at 5 s) a car passes below the balcony: the headlight clip plays, screen-blended over the room, fading in and out over half a second.
- Dust turns in the sconce's light (about 61 % across, 36 % down the render).
- Over it all: scan lines rolling, grey tape snow, a vignette and the left-hand shade behind the menu, and every 14–24 s a tracking glitch (a band rolling up the picture, a jump, the colours tearing to 9 px).
- The camcorder's display: “PLAY ▶” blinking at the top right and an SP tape counter running from 0:00:00.
- The menu is set in Big Shoulders Display with the VHS colour fringe; the choice under the pointer or keyboard focus gets the red bar and a blinking ▶. The logo breathes like a tube.

Hidden tabs hold every timer and pause the animations. Reduced motion keeps the still picture, its grade, the scan lines and one frame of snow: no creep, drift, dust, flicker, headlights, glitches or blinking.

## Sound

The title music is “Creepy Music Box”, supplied by the studio (`art-source/audio/music/dark-music-creepy-music-box.mp3`, source and licence to be recorded before release). `tools/audio/make-welcome-music.sh` trims its silences, crossfades its last 4 s into its start for a seamless 176.6 s loop, levels it to -20 LUFS and writes `public/assets/ui/mus_welcome_music_box.ogg` (Opus) and `.m4a` (AAC fallback). `src/audio/WelcomeAmbience.ts` streams it through a looping audio element into Web Audio. Sound is on by default: playback is attempted as soon as the title appears, before the saved-game lookup, and otherwise starts at the player's first click, tap or key press. When the browser blocks autoplay, the footer says “Music ready · click anywhere”; “Enable sound” is reserved for a saved mute preference. Returning to the tab also retries the audio context. It follows the shared sound setting and the footer toggle, mutes and pauses in hidden tabs, and fades away over 1.2 s when a game starts, after which the element and its audio context are released.

## Behavior

The default URL opens the title screen before hardware detection and game initialization. New game starts the prologue; Continue uses the existing IndexedDB autosave and checkpoint loader. Unreadable or unavailable saves receive a visible status message. Restarting with an existing save asks for confirmation inside the game. Settings persist sound, mouse sensitivity and inverted vertical look; changes apply at startup. Settings remain usable for the current session if local storage is unavailable. Arrow keys, Home/End, Tab and Enter support menu navigation. Dialogs use native focus management and Escape dismissal. Fullscreen is requested only when its button is clicked.

Existing `?start=act1`, `?continue` and recognized spike URLs retain their direct entry behavior. The engine's existing requirements page still handles unsupported devices. Game loading failures show a return-to-title action. The in-game listening screen handles pointer capture and audio unlock when the player presses Enter.

## Listening screen

After the scene loads, a dedicated listening screen replaces the old click-to-begin card. It matches the title screen: behind it is the title's studio, graded the same, heavily blurred and slowly drifting, as if the eyes have not adjusted to the dark, under a vignette, the tape's scan lines and snow and the camcorder's “PLAY ▶”. The logo sits above “LISTEN CLOSELY.” in heavy tape capitals with the VHS colour bleed. Below it come the headphones recommendation, the line explaining that directional sound helps locate things in the darkness, and “Press Enter to begin” on the menu's red bar with its blinking play mark. An L–R line under the prompt lights up on the side a whisper is crossing. Enter starts the scene from anywhere on the screen; the focused button also supports pointer activation. Clicking the background does not start play.

While it waits, the screen has its own quiet soundscape (`src/audio/EntryAmbience.ts`, synthesised in `entryDread.ts` and `dread.ts`): a low drone with two tones beating against each other, and rain far off. Every 5.5–7.5 seconds a whisper crosses the head from the left ear to the right, a little closer each time, sometimes followed by knocks behind to the right or boards creaking to the left. It is kept well below the welcome screen, so players can set their volume. Pressing Enter cuts it all off under a sharp breath at the ear and a heavy thud, and the scene fades in on the silence that follows. Browsers allow sound only after a gesture: coming from the title menu it plays, and on a direct link the screen stays silent until Enter. It respects the shared sound setting and mutes in hidden tabs.

Audio unlock and pointer capture run synchronously inside the activation gesture. Repeated, composing and modified Enter presses do not start play, and activation is guarded during the 650 ms departure fade. The listener is removed and focus returns to the canvas before the scene continues. Reduced-motion preferences skip the departure delay. Entry styling is removed before ordinary story cards are displayed.

`/tests/browser/entry.html` previews the real screen without touching saves or loading the game. Press Enter to verify activation, audio unlock, focus restoration, listener removal and ordinary story-card styling; pointer capture is reported separately because embedded browsers may reject it. Preview again repeats the check.

## In-game text

Every screen shares the title screen's look through the tokens and classes in `src/ui/html/design-system.css` (redone 30 November 2026): near black, bone text (#e6dfcf) and the logo's red (#b3231a). Headings, menu choices, buttons, labels, keycaps, the loading bar, the speaker in subtitles, the objective, the night clock and the “Saving” light (a blinking REC dot) are set in Big Shoulders Display with the VHS red/cyan colour bleed (`--ui-tape-fringe`); reading text (subtitles, hints, notes, credits) stays in Ubuntu for legibility. A button's hover and keyboard focus is the menu's solid red bar; primary buttons sit on it. Panels (the title's dialogs, the satchel, requirements and error pages) are dark tape with scan lines and a red bar across the top (`--ui-tape-panel`). Full-screen views add `.ui-tape` (rolling scan lines and snow) and `.ui-osd` (the camcorder's display). Letter spacing is dropped for Khmer.

- The pause menu is the frozen frame as a paused tape: drained of colour and trembling, scan lines and snow, “❚❚ PAUSE” blinking at the top right, the logo, the night's clock, a heavy “PAUSED” that tears out of register now and then, and the title's red-bar menu on the left (the pointer moves the bar; Up and Down walk it). The eyes at the edge of the dark remain.
- The end credits leave the paper for the tape panel with the logo.
- The Credits dialog opens with the logo.

Physical paper (documents, the notebook, the other ending pages) keeps its own palette and Georgia headings, without the colour bleed. `/tests/browser/text-system.html` shows every screen, the pause menu included.
