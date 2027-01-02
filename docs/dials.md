# Dials

The dial of the watch shows the rank. It changes by itself when a level opens the next one, also in the middle of the match, and there is no menu for it. With a rifle in hand it is the brightest thing on screen, so this is the one reward nobody has to look for. Names and levels stand in `src/sim/dials.ts`. Only the player sees the dial, and the match server never hears of it.

| Level | Dial          | Look                                                            |
| ----- | ------------- | --------------------------------------------------------------- |
| 1     | Enamel        | The one in the texture: cream with fine cracks and black ink    |
| 6     | Silver Sunray | Silvered metal, ground from the middle outwards                 |
| 12    | Salmon        | Copper with the same ground rays                                |
| 19    | Black Lacquer | Glossy black with gold ink, and gold hands instead of blue ones |
| 25    | Guilloche     | Gold with engine-turned waves                                   |

The levels are the ones at which little or nothing else opens.

## How it is drawn

- `src/view/arms/dial.ts` adds its code to the material of the watch. It finds the dial by its place in the texture, the upper left quarter of the sheet that `tools/arms/chrono.py` makes, and the ink by its darkness. There is no texture for the new dials.
- The code is in the material from its first compile, and one shader holds all dials. A new level in a fight compiles nothing.
- The ground rays use the same light as the bezel: `gunTurned` and `gunGroove` in `look.ts`, here with the grooves running outwards. That gives the two bright fans that turn when the wrist moves.
- A change sweeps round clockwise from twelve in 1.1 s of real time, so it also runs while time is slow. The first dial after loading is there at once.
- The ring of 48 marks is the charge and the same on every dial.

`src/view/arms/change.ts` holds what the dials and the weapon finishes share: the running change, which ends faster when the next one waits, and the way to add code to a material that `look.ts` has dressed.

## Changing or adding one

Add a line to `DIALS` and a branch to `dialOf`. The order in `DIALS` is the number that the shader gets. Then look at it: `node tools/bench.ts arms dial- 2560x1440` shows every dial in the hands, large enough to look at it closely, and `dial-change` one in the middle of a change.
