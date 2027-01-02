# Weapon finishes

A finish changes how the metal of a weapon looks and nothing else. It gives no advantage, so the match server never hears of it, and only the player who wears it sees it. The names, lines and levels stand in `src/sim/finishes.ts`.

| Level | Finish         | What it is                                                            |
| ----- | -------------- | --------------------------------------------------------------------- |
| 4     | Stonewashed    | Grey steel, tumbled until every edge is soft                          |
| 7     | Sand           | Matt ceramic coat over metal and wood                                 |
| 10    | Case-hardened  | Straw, bronze and grey clouds with dark veins                         |
| 13    | Perlage        | Overlapping ground spots, each one with its own turning shine         |
| 17    | Geneva Stripes | Broad bands of fine curved grinding, as on the bridges of a watch     |
| 22    | Rose Gold      | Small pyramids on the sides, polished on top                          |
| 28    | Meteorite      | Crossing bands of a slowly cooled iron, as in a cut and etched sample |

Together with the characters, rifles and parts, something opens at every one of the first eleven levels. `test/finishes.test.ts` holds that.

## How it is drawn

- `src/view/arms/finish.ts` adds one function to the materials of the weapon. How that is done, and how a change runs, is in `change.ts`, which the dials of the watch use as well (`dials.md`). It changes colour, roughness, metal and the slope of the surface before the light is counted. There is no texture: patterns come from the position on the weapon in metres and from the grain picture that the arms already use. So a spot of perlage is 11 mm wide on every weapon, and no picture can turn soft.
- `COATED` names the materials that take a finish. The stock of the sniper rifle, rubber, glass, gloves and the watch do not.
- Patterns stand on the large side faces only. Top and back get a satin brushing, because a pattern on small steps looks like a printed wrap. Patterns fade out when one of their steps gets smaller than about two pixels.
- Brass screws and bright worn edges keep their own look. Under Perlage, Geneva Stripes and Meteorite the wood turns to ebony, under Rose Gold to a dark red.
- Perlage and Geneva Stripes shine like the bezel of the watch: `gunTurned` and `gunGroove` in `look.ts` say how strongly a surface is ground and in which direction the grooves run.

## What it costs

- A weapon in the hands compiles the finish only once one is worn. Everybody else runs the same shader as before. `polish(finishes, warm)` in the arms calls `warm` when something new has to be compiled. The game then compiles it in the next frame while nothing is drawn, so the first step into the match does not stutter.
- The armory compiles it for all its weapons while the door says that it opens. Changes there spread over the metal in 0.7 s. Whoever picks the next one before that sees the running change end three times as fast, and then the next one start, so nothing jumps.
- One shader holds all seven. Changing between them compiles nothing.

## Changing or adding one

1. Add a line to `FINISHES` and a branch to `coatOf`. The order in `FINISHES` is the number that the shader gets.
2. Look at it: `node tools/bench.ts arms coat-<id>` shows it in the hands and from the side on four weapons, `node tools/bench.ts armory finish` in the armory.
3. Make the tiles again: `node tools/armory/swatches.ts`. It photographs the same place on the R-74 in every finish and writes `public/armory/finishes.webp`. A new finish also needs a line for its place in `armory.css` and a new width of the strip.
