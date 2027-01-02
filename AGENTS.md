# Stillfall, for agents

A first-person shooter in a research town where time can be stopped. One player and computer-run squads fight a team match. Online, everybody fights everybody in a match that always runs. Three.js, Vite, strict TypeScript, no framework. Read this file first, then the notes in `docs` on the part you change.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | the game on a local address |
| `npm run check` | types, lint, file rules, unused code, copied code, format, tests, build and its size. It passes before every pull request, and CI runs the same command |
| `npm run format` | puts every file in shape |
| `node --test test/world.test.ts` | one test file |
| `node tools/probe.ts` | runs three minutes of a bot match on the real level and prints the outcome |
| `node tools/balance/lab.ts` | plays thousands of duels and whole rounds of ten without graphics and prints how the weapons compare. `--out a.json` keeps the numbers, `--against a.json` compares two builds. See `docs/balance.md` |
| `node tools/rehearse.ts` | plays the staged takes without graphics and prints their timing |
| `node tools/shots.ts shots/game open,snipe=1/2.5` | after `npm run build`, captures frames of the staged takes |
| `node tools/playtest.ts` | plays the build inside a sandboxed frame like the one on Open Web Arcade |
| `node tools/duel.ts local ws://127.0.0.1:8834/v1/stillfall` | after `npm run build`, lets two browsers play in one live match on a match server of your own |
| `node tools/net-lines.ts still3,far 1,2` | plays the online match over bad lines, slow pages and wrong clocks and prints how well each holds. Without names it runs all of them, which takes minutes |
| `node tools/net-hour.ts 60 1` | plays an hour of the online match while people join, rest, leave and lose their line, and checks the match after every step. Takes about four minutes |
| `node tools/net-odd.ts 100000 1` | feeds random, cut, overlong and spoiled messages to everything that reads them, and to a page |
| `node tools/returns.ts 60 1 5` | plays an hour of the online match with five people and counts how soon they fall again after coming back, by place. Takes about half a minute |
| `node tools/bench.ts <lab>` | captures a test bench from `lab/` |
| `node tools/start.ts dist 50 100` | times a start of the build over a slow line (Mbit/s, latency in ms) |
| `node tools/sharpen.ts world:street,arms:sniper-hip` | proves that the change from small to full pictures cannot be seen |
| `node tools/arrival.ts` | after `npm run build`, prints frame times and uploads around the arrival of the Warden |
| `node tools/lag.ts 2560x1440` | after `npm run build`, plays by itself and prints the time from the start of a frame, when the mouse position is taken, to the finished picture. `DIST` names another build to compare with. With `20 15 free` at the end the screen does not hold the rate back, like a fast screen |
| `node tools/film.ts open:0.3:5,close:0.4:4:card` and `node tools/cut.ts out.mp4 open:0:5,snipe:1:6` | record takes with sound and join them. Times given to `cut.ts` count from the start of each recorded clip. A fourth argument lays music under the sound |

## Where things are

| Folder | What lives there |
| --- | --- |
| `src/sim` | the rules in fixed steps, 60 a second: collision, navigation, ballistics, bots, time. No Three.js, no DOM, no clock, no `Math.random` |
| `src/sim/weapons.ts`, `fittings.ts`, `accuracy.ts` | the numbers of the weapons and their parts, how movement and recoil move a shot. Change them with the balance lab. See `docs/balance.md` |
| `src/net` | the online match: messages, prediction, the host a server wraps. No Three.js, no DOM. See `docs/online.md` |
| `src/view` | what is drawn. It reads the simulation and never changes it. `contract.ts` and `docs/contract.md` define the seams |
| `src/view/world`, `soldiers`, `arms`, `fx`, `render`, `hud` | the town and its baked light, the soldiers, the first-person weapons, effects, post-processing, the overlay |
| `src/sim/cast.ts`, `src/game/muster.ts`, `src/ui/muster.ts` | the characters a player chooses from and the screen that shows them. See `docs/cast.md` |
| `src/ui` | the menus: clock, split flaps, controls, springs. See `docs/menus.md` |
| `src/view/armory`, `src/ui/armory`, `src/game/outfit.ts` | the armory: a weapon in 3D, its parts and the saved choice. See `docs/armory.md` |
| `src/view/badge` | the kill badges: one medal, one emblem for each award |
| `src/sim/slide.ts`, `src/view/soldiers/skid.ts` | the slide: its rules, its numbers and how it looks. See `docs/slide.md` |
| `src/sim/grenades.ts`, `src/sim/smoke.ts`, `src/game/lobs.ts` | grenades: their rules, and what brings their pictures together. See `docs/grenades.md` |
| `src/sim/melee.ts`, `src/view/gadgets/cuts.ts` | the knife: its rules and its movement. See `docs/knife.md` |
| `src/audio` | sound, live and offline for recordings |
| `src/game` | ties simulation, view and sound together; the way into the live match; staged takes for captures |
| `src/lab`, `lab` | test benches for single parts |
| `src/input.ts`, `src/loop.ts`, `src/main.ts` | keys, the clock, menus and start-up |
| `test` | one test file per part, named after it |
| `tools` | the checks, asset makers and measurements |
| `assets/half` | the pictures of the models at half size, for a quick start. `python3 tools/halves.py` writes them after a change to a model. See `docs/world.md` |

## Code

- Strict TypeScript only, for the game, its tests and its tools.
- No `any`, no `@ts-` comment, no `eslint-disable`. Use `unknown` and narrow it when you cannot know.
- A shape used in two files is one named type in one place. Import it.
- No comments in the code. A reason, a measured number or a trap goes into `docs`.
- A file has at most 1,000 lines, tests and tools included. Split it by what its parts do. Only what a tool writes, in a `generated/` folder, may be longer.
- Never weaken a check or add an exception to get a change through.
- Look for an existing helper before you write one.
- A bug fix brings a test that fails without it.

## What must not change by accident

- The same seed and the same keys give the same run. `test/world.test.ts` checks it.
- Only assets that may be passed on go into `public/`. Each has a line in `docs/credits-*.md`. Restricted files live in the ignored `private/` folder.
- `?mute` keeps the game silent and `?seed=N` fixes the match.
- The look comes before the size. Never lower the quality of a picture, model or sound to save room: pack it without loss, and raise the budget in `tools/build-budget.json` when something good needs it. The budget is the size of the build when every file is packed. It is there to notice a file that slipped in. Open Web Arcade takes 200 MB, and a release adds one private file of 0.6 MB.
- What the player waits for is what loads before the title, not the size of the build. So a new file is fetched when it is needed, or during play, and large pictures start with their small copy (`docs/world.md`, Small pictures first).

## Playtests

Start muted. Check the built game in motion at its real size.

## Pull requests

Every change goes on a branch and through a small pull request. Say in plain words what changed for the player and how it was checked.
