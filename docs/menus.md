# Menus

The loading screen, the title, the characters, pause, match over, settings, leaderboard and patch notes. The theme is the clock of Meridian, which stopped at 7:42. The overlay during play (`src/view/hud`) is not part of this.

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
| `src/ui/fields.ts` | Slider, choice and the choice between Off and On |
| `src/ui/picture.ts` | The page Graphics: one row for each entry of `graphicsRows`, and the words that say what Auto stands for now |
| `src/ui/sheets.ts`, `tabs.ts`, `options.ts` | Opens the settings and the patch notes over title, pause and match over; the pages of the settings; what they change |
| `src/game/notes.ts`, `src/ui/notes.ts` | The patch notes, how long ago each came, and the card on the title for people who have been here before |
| `src/ui/label.ts` | Changes a text without a jump |
| `src/ui/caps.ts` | The key caps and their table |
| `src/ui/tips.ts` | The lines below the clock that say how to play |
| `src/ui/muster.ts` | The character screen: the boards, the strip, the lock, the keys |
| `src/ui/result.ts` | The numbers of the match |
| `src/ui/live.ts` | The line beside Play online about the live match, and the buttons that need it. See `docs/online.md` |
| `src/ui/party.ts` | The button "Play with friends", the row that opens below it, and whose match it is while the game loads |
| `src/ui/update.ts` | The bar that offers a new version, in a fight and in the menus |

`document.body.dataset.screen` stays the one source of truth (`load`, `title`, `muster`, `play`, `pause`, `over`) and changes at once. The pictures follow it. Tools and the playtest wait on it, so never delay it until an animation is over.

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

A cell that ends blank falls blank at once. It used to flip through 7, 8 and 9 after the word was already complete.

## Characters

The people of `src/sim/cast.ts` come from different years, so each has a name on the large board and a year on a smaller one with brass digits.

- The year is the last thing to land. Every digit turns a fixed number of leaves, two more for each place (`stride`), so the year settles from left to right and the last digit counts up to its value: 1915, 1916, 1917. The further the journey, the longer the roll (`leap`): 0.8 s from 1993 to 1989, 1.2 s from 1989 to 1665. The name is readable after half a second. When the last digit lands the board gives way by 2.5 px, glows and clicks.
- The title and this screen share one board. `data-twin` marks it in both, `screens.ts` starts the new one where the old one stands and hands over the shade at the same moment, and `Board.take` copies the leaves that are still in the air. STILLFALL turns into the name and back, also in the middle of a roll. Both boards need the same width for this, so a rule that changes `#name` must change `#who` too.
- Looking and choosing are two things. The cream plate is under the one you look at, the brass tick is on the one you play. Looking at a locked one is free. The button of a locked one says at which level it opens and fills by the levels climbed so far. It stays focusable (`aria-disabled`), and pressing it rattles the padlock.
- `createRoster` asks `level()` every time and keeps nothing of it. A saved choice above the level is not worn, but it stays saved, so it comes back with the level.
- A character that has opened and has not been looked at has a brass mark, on the title's button and on the portrait. Looking at it while it was locked does not count. The ones already looked at are in the settings as `seen`.
- Left and right or A and D switch, Enter chooses, Escape goes back. A held key switches every 220 ms, because every switch loads a figure. The strip is a radio group, so Tab enters it once and the arrows take the focus along.
- The button on the title is not there on a phone, because the screen needs the loaded game.
- The letters are painted 3.5 s after the title, three at a time, so that the first opening does not stall.

## Play with friends

The button stands beside Play online and Single player, as the third way to play. It comes when the page knows that the arcade and the match server can do it, and leaves no gap before.

- One press makes the match and copies the link. The button says "Link copied" for 2.6 s and is "Copy the link" from then on. It keeps the width of its longest word, so nothing beside it moves.
- A row then opens below: three choices for the free places (friends and bots, strangers too, just friends) and "Back to the live match", which lets go of the friends. Whoever came through a link gets only the way back. The row opens with its height, because the panel stands in the middle and would jump otherwise. Closed it takes no room.
- The pause screen has the same row with the button in it, but only in a match of friends.
- Whose match it is and who is there stands in the line beside the buttons, because that is where Play online leads. Names longer than the window end in an ellipsis.
- When the browser refuses to copy, the link stands in the row in place of the choices, selected, until the player clicks elsewhere.
- On the loading screen two lines stand below the early button. The page knows from its address that it needs them, so nothing moves when the answer comes. Below 620 px of height they take the place of the line that says how to play.
- On a phone the title says that a friend has invited you, and to open the link on a computer.
- At 793 x 446, the stage on the arcade's page, three large buttons and the line do not fit side by side. Below 480 px of height the buttons are a little smaller there and the line stands in two.

`node tools/bench.ts hud friends 793x446` shows every state without loading the town.

## Motion

All springs are real ones with stiffness and damping: `SOFT` 150/23 for screens, `CRISP` 420/37 for controls, `LIVELY` 520/27 for knobs and buttons. A new goal takes over the present place and speed, so anything can be interrupted at any moment.

With `prefers-reduced-motion` nothing travels: elements fade, boards show the word at once, the ring fades away instead of growing and the balance wheel stands still. The hands still turn with the progress, but the slow creep of the minute hand before the script has loaded is off.

## Controls

No element is drawn by the browser. A button is as wide as its word, with 13 px on each side and 34 px of height; the two that start a match on the title have 44 px. Corners are 2 px, plates are flat: cream for the one thing to do next, dark glass for the rest, and the glass turns cream under the mouse. Type is Saira at 80 percent of its width, the same font as the overlay, so the page loads one family. Only the boards keep Archivo.

Slider: `role="slider"`, arrows, Page Up and Down, Home and End; the mouse drags on the rail only, a click on the number changes nothing. Off and On is a radio group of two (`createToggle`). Aim mode: a radio group with arrow keys. Focus is a flat brass plate behind the control, not a ring. Settings are stored as before in `stillfall.settings`.

Play online joins the live match, Single player starts one against bots with the bullet camera. The line beside them says who is in the live match. That line and the buttons marked `data-when="live"` are always in the page and fade with a spring; while they are out they are `inert`, so the keyboard skips them, and they stand last in their row so that they leave no gap.

Settings, patch notes and leaderboard are sheets: one heading, one way back (button or Escape), one page that scrolls as a whole. `screens.ts` moves them like any screen. The pages of the settings lie on top of each other, so the sheet keeps its place when the page changes, and the pages that are out are `inert`.

The page Graphics is drawn from `graphicsRows`, so a new setting there needs no work in the menus. The render scale stands between Quality and the rest, because it belongs to the player and not to the quality. Every change goes to the running picture at once: `adorn` in `main.ts` calls `applyGraphics` and draws the paused match again when it is through. The automatic resolution calls it too, because Quality on Auto follows it, and then the dim word beside Quality changes as well ("Auto (High)").

The slider's value is applied when it is let go, because every step of the render scale builds new render targets.

Show frame rate writes into `#rate`, 12 px from the left and 46 px from the top. The arcade lays its own button over the game at 8 px, 30 px wide, so the corner itself is taken.

Cyan belongs to stopped time. In the menus only the key cap of "Time bubble" has it.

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

- The portraits stand above the cream plate and their dark cards below it. That only works while the portrait buttons have no transform of their own, so the picture inside grows and never the button.
- Two movers on one element overwrite each other. A button that grows on hover sits in an `.act` or `.row` wrapper, and the wrapper slides in with the screen.
- `.cap` is not free as a class name inside the clock: generic names from the menus once drew a box around its hub.
- An SVG noise filter as the wall's grain cost 217 to 250 ms in two of five openings, because Chrome paints the growing layer again at its largest size. The grain is a small picture for that reason.
- The cut into a match first went through black. It read as a blink. Now the last picture of the lobby is copied to a canvas and dissolves into the match. The copy must happen in the same task as `game.frame`, or the drawing buffer is empty.
- `game.frame(0)` would divide by zero in the arms. Use the tiny step `BLINK`.
- Pointer lock and sound need the click itself. `lock.take()` and `wake()` stay outside the dissolve.
- `max()` with a percentage inside a gradient's size is invalid in Chrome and drops the whole shade without a warning. Use `vw` and `vh`.
- The `hidden` screens have no size. Measure boards inside `screens.behind`.

## Patch notes

Every release gets an entry at the top of `src/game/notes.ts`: version, the minute it went live in UTC, a title and at most a few plain lines. The sheet and the links under the buttons say how long ago that was and count on while the page is open. Somebody who has played before sees the newest entry once as a card on the title. `note` in the settings remembers the version that was shown.

## A new version

The arcade's page hears of a newer build within 30 seconds and passes it on (`OWA.update`). The bar stands at the top below the score, in a fight and in every menu, with one button and the key U. In the menus it stays. News that comes during a fight stands for 14 seconds. It comes back for 6 seconds after every death and every round, and it stands for 6 more when a fight starts while it is up, because the player has read it in the menu. U works only while the bar is there, and only if the player has not given that key to something else. Settings are saved first, then the page loads the new build.

Until 0.8.0 the line in the corner faded in and was gone half a second later: the style sheet had `opacity: 0` for it, and `mover.ts` clears its own value when a fade is complete. So the style sheet never hides what a mover shows. `test/menus.test.ts` checks that.
