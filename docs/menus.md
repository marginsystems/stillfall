# Menus

The loading screen, the title, pause, match over and controls. The theme is the clock of Meridian, which stopped at 7:42. The overlay during play (`src/view/hud`) is not part of this.

| File | What it holds |
| --- | --- |
| `index.html` | All screens as markup. The clock is complete without any script, so it stands before the game's code has loaded |
| `src/style.css` | Layout, type, colours and the clock's pictures, which are built into the style sheet |
| `src/ui/spring.ts` | The springs: place and speed at any time, in closed form |
| `src/ui/mover.ts` | Moves one element with a spring. Writes only `transform` and `opacity` |
| `src/ui/dial.ts` | Turns the hands with the progress, stops them, opens the ring onto the scene |
| `src/ui/drum.ts` | The order of the letters on a flap drum and the fall of one leaf. No DOM, tested |
| `src/ui/flaps.ts` | Draws a split flap board on a canvas |
| `src/ui/screens.ts` | Hands over from one screen to the next |
| `src/ui/veil.ts` | The dissolve between the lobby and a match |
| `src/ui/fields.ts` | Slider, switch and segmented control |
| `src/ui/label.ts` | Changes a text without a jump |
| `src/ui/caps.ts` | The key caps and their table |
| `src/ui/tips.ts` | The lines below the clock that say how to play |
| `src/ui/result.ts` | The numbers of the match |
| `src/ui/live.ts` | The two lines beside Deploy about the live match, and the buttons that need it. See `docs/online.md` |
| `src/ui/update.ts` | The "New version. Update" buttons on the title, pause and match over, and the line in the corner during a fight |

`document.body.dataset.screen` stays the one source of truth (`load`, `title`, `play`, `pause`, `over`) and changes at once. The pictures follow it. Tools and the playtest wait on it, so never delay it until an animation is over.

## The clock

The dial, ring, movement and hands are separate pictures rendered in Blender with Cycles: one light from the upper left, like the sun in the game's title shot. They are 198 kB together and sit inside the style sheet, so the clock is there with the first paint and never builds up piece by piece.

The hands are rendered at 7:42. A turn of 0 degrees therefore means finished, and a hand can never end a little off. At progress `p` the minute hand stands at `(p - 1) * 252` degrees and the hour hand at `(p - 1) * 21`, so the clock runs from 7:00 to 7:42.

Progress comes in steps while the main thread is busy for up to half a second. Each step starts a Web Animation with 45 keyframes that runs on the compositor: a spring to the real value, then a slow drift to 60 percent of the way to the next step. The hand never goes backwards and never passes the next step. The balance wheel swings in a CSS animation and dies down with a spring when the time stops.

When everything is ready the dial fades, and the wall and ring grow past the edge of the screen in logarithmic steps, so the speed looks even. The live scene is behind it the whole time.

Below the clock one line at a time says how to play (`tips.ts`), a new one every 4.2 s, with the same key caps as the title and the player's own keys. Stopping time comes first, because a fast start shows only two or three. An action without a key has no tip. The line is left out on touch screens and below 400 px of height, where there is no room for it.

When loading fails the hands stay where they are, the balance wheel runs down and the line below says why and what to do.

To change the clock: `src/ui/clock/clock.py` is the scene (`Blender -b -P clock.py -- <folder> 1200 140 face,ring,wheel,cock,hour,minute,cap`, about a minute on an M-series Mac). It needs `archivo.ttf` beside it, a plain TrueType copy of the font. `pack.py <folder> src/ui/clock` writes the pictures and the blurred shadows of the hands, `wall.py` writes the grain of the wall.

## Split flaps

Every cell is a drum with a fixed order (space, A to Z, 0 to 9, or digits only for numbers) that turns forward only. A full drum would take more than two seconds, so a board skips to the last few leaves before the wanted letter. A leaf falls with `u ** 1.9`, close to free fall, for 105 ms, and a new one starts every 62 ms, so two or three are in the air at once. Only the last leaf bounces.

A new text in the middle of a roll keeps every leaf that is already falling. The new roll starts from the letter which the last of them brings, when that one lands. A leaf that lands covers all leaves before it, also one that still bounces.

The board draws on a canvas and only while something moves. A frame costs 0.12 ms on average and 0.3 ms at most on the main thread (nine cells, M-series Mac, 1720 x 968). Letters are painted once per size and kept. The title's letters are painted behind the clock and the result's during the 2.5 seconds between the last kill and the match over screen.

The boards of the match over screen rattle as they turn: one `ui.flap` for each board, at the moment it starts. With `prefers-reduced-motion` they do not turn and stay silent. The title's board turns before the first click, so the browser does not let it sound.

Each board has the plain word beside it for screen readers.

## Motion

All springs are real ones with stiffness and damping: `SOFT` 150/23 for screens, `CRISP` 420/37 for controls, `LIVELY` 520/27 for knobs and buttons. A new goal takes over the present place and speed, so anything can be interrupted at any moment.

With `prefers-reduced-motion` nothing travels: elements fade, boards show the word at once, the ring fades away instead of growing and the balance wheel stands still. The hands still turn with the progress, but the slow creep of the minute hand before the script has loaded is off.

## Controls

No element is drawn by the browser. Everything is 28 to 36 px high except Deploy on the title, which is 56 px so that nobody misses it. Slider: `role="slider"`, arrows, Page Up and Down, Home and End; the mouse drags on the rail only, a click on the number changes nothing. Switch: `role="switch"` on a button. Aim mode: a radio group with arrow keys. Focus is a flat brass plate behind the control, not a ring. Settings are stored as before in `stillfall.settings`.

Deploy joins the live match when there is one and starts a match against bots when there is none, so there is only one thing to press. The lines beside it say which. Both lines and the buttons marked `data-when="live"` are always in the page and fade with a spring; while they are out they are `inert`, so the keyboard skips them.

The render scale is applied when the slider is let go, because every step builds new render targets.

Cyan belongs to stopped time. In the menus only the key cap of "Stop time" has it.

On a touch device or below 720 px the key table is replaced by a line that says the game needs a keyboard and a mouse. A device that has nothing but a touch screen does not load the game at all (`standby.ts`): it gets the title over a still picture, `ui/still.webp`. Until 0.4.6 a button there loaded the whole game. Its pictures take 3,114 MB on the graphics card, and an iPhone closes a page at about 1,000 to 1,400 MB, so the button crashed the page every time. The game makes the picture itself: the street at 0.7 m, 79 degrees, square, so that both clocks fit into the strip that a phone shows upright. The title fits without scrolling down to 366 x 229, the box of a phone's arcade page.

## Numbers

Measured on this part alone, before the other parts of the round were merged.

| | Before | Now |
| --- | --- | --- |
| Style sheet | 4 kB | 278 kB (203 kB gzip) |
| Script | 1,189 kB | 1,210 kB (391 kB gzip) |
| Fonts | | 28 kB more |
| Added in all | | 0.32 MB |
| Loading screen visible at 100 Mbit, 20 Mbit, 8 Mbit | 74, 211, 268 ms | 185, 432, 751 ms, dark page before |
| Animations left running during a match | 0 | 0 |
| Main thread on the deploy click | | 6 ms |
| Main thread on the pause key | | 8 ms |
| Longest gap between two frames when the controls open | 50 to 67 ms | 50 to 67 ms |
| The same for a switch, a choice, a new key and a reset | | 17 ms |
| The same for deploy, which builds the match | 483 to 500 ms | 517 to 717 ms |

The shade under the text keeps clear of the sky, so the sunset stays warm. Every line of text has a contrast of at least 8.9:1 against the storm scene behind it at 1720 x 968 (median of its pixels, measured without the text's own shadow).

## Traps

- Two movers on one element overwrite each other. A button that grows on hover sits in an `.act` or `.row` wrapper, and the wrapper slides in with the screen.
- `.cap` is not free as a class name inside the clock: generic names from the menus once drew a box around its hub.
- An SVG noise filter as the wall's grain cost 217 to 250 ms in two of five openings, because Chrome paints the growing layer again at its largest size. The grain is a small picture for that reason.
- The cut into a match first went through black. It read as a blink. Now the last picture of the lobby is copied to a canvas and dissolves into the match. The copy must happen in the same task as `game.frame`, or the drawing buffer is empty.
- `game.frame(0)` would divide by zero in the arms. Use the tiny step `BLINK`.
- Pointer lock and sound need the click itself. `lock.take()` and `wake()` stay outside the dissolve.
- `max()` with a percentage inside a gradient's size is invalid in Chrome and drops the whole shade without a warning. Use `vw` and `vh`.
- The `hidden` screens have no size. Measure boards inside `screens.behind`.

## A new version

Open Web Arcade tells a running game that a newer build is live (`OWA.update`). Nothing reloads by itself. The buttons save the settings and call `OWA.update.apply()` in the same press, because the arcade takes the call only while a press counts. During a fight a line below the map says to press Esc, and no key of the fight is taken. Outside the arcade nothing shows.
