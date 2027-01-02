# The cast

Seven people a player can be. The clock of Meridian stopped at 7:42, so people from different years are caught in the same storm, and each of them carries a year. `src/sim/cast.ts` is the one list: id, name, year, one line, and the level that opens them.

| Who | Year | From level | Body | Near, mid, far triangles | Loose cloth |
| --- | --- | --- | --- | --- | --- |
| Surveyor | 1974 | 1 | `public/soldiers/rifleman.glb`, as before | 47,656, 18,371, then the light body of `thin.ts` | |
| Aviator | 1917 | 2 | `public/cast/aviator.glb` | 27,594, 21,699, 8,291 | coat tails, two ends of the scarf |
| Diver | 1898 | 3 | `public/cast/diver.glb` | 48,139, 17,397, 6,245 | |
| Watchman | 1993 | 5 | `public/cast/watchman.glb` | 27,543, 15,727, 5,529 | the whole coat below the hips |
| Astronaut | 1989 | 8 | `public/cast/astronaut.glb` | 48,850, 17,327, 6,228 | |
| Surgeon | 1665 | 11 | `public/cast/surgeon.glb` | 49,440, 21,725, 10,179 | the whole coat below the belt |
| Engineer | 2093 | 15 | `public/cast/engineer.glb` | 46,679, 17,481, 6,362 | |

The level comes from `levelNow()` (`docs/online.md`). Alone against the bots a player gets to level 3, so the Aviator and the Diver are there for everybody. The others wait in the live match, and the lock on the character screen says so. Somebody signed out on a new browser falls back to the Surveyor until the level is known again (`wornAt`).

## Where things are

| File | Role |
| --- | --- |
| `src/view/soldiers/wardrobe.ts` | loads a body the first time somebody wears it. Nothing is fetched at the start |
| `src/view/soldiers/worn.ts` | the surface: weave and grain up close, rain, drips, beads, mud at the boots |
| `src/view/soldiers/cloth.ts` | swings coats and scarves on lines of bones |
| `src/view/soldiers/parade.ts` | the figure on the character screen, with cloth, a slung gun and a look at the camera |
| `src/view/soldiers/acts.ts` | what it does: steps in, makes a gesture, stands, and after 6.5 s of standing makes another one. Two gestures take turns |
| `src/game/muster.ts` | the place in the town, the camera, and time coming to a stop |
| `lab/cast.html` | the test bench: everybody in a row, in motion, close up, falling, and the gestures as a strip |
| `tools/soldiers/cast/` | how the bodies, the clips and the small portraits are made |

`SoldierPose.look` says who a soldier is drawn as. Without it, and until the body has arrived, the soldier wears the uniform of the kind and team. A body swaps in only on somebody alive. The player's own body is a shadow and a reflection, so there the look comes from `View.look`, which `Game.become` sets. (`Game.wear` is something else: the parts on the guns.)

A look changes nothing in the rules. Everybody has the same boxes to hit and the same speed.

In the live match everybody sees everybody's character (`docs/online.md`).

## The character screen

Opening it stops time in the battle behind the title. The flow of time falls to zero in 0.9 s and comes back in 0.45 s (`Stage.flow`). Only the drawing knows about it: `still` in `src/game/game.ts` lends the world a scale of zero for one picture, and the rules take no step. Soldiers within 3.2 m of the line from the camera to the figure are left out.

The feet of two movements stand up to 30 cm apart. While one melts into the next, `acts.ts` keeps each foot where it stands until it is lifted over, first the left, then the right. Without that they slid by more than 5 cm while they carried the body, and the test "no foot slides" fails.

The figure stands at (-1.3, -18.8), where the low sun reaches the ground through the whole square, with a puddle in front and Laboratory 2 behind. The camera looks almost along the light. Against the light the town is prettier and the people are black.

## How a body is made

Five of the six sources came without bones.

```bash
blender -b --factory-startup -P tools/soldiers/cast/lift.py -- <sources> <lift> diver surgeon
blender -b <lift>/astronaut.blend -P tools/soldiers/cast/relief.py -- <lift> astronaut AStronoaut_Baked
python tools/soldiers/cast/fold.py <lift> astronaut AStronoaut_Baked
python tools/soldiers/cast/make.py <lift> public/soldiers/rifleman.glb public/cast diver surgeon
blender -b --factory-startup -P tools/soldiers/cast/shade.py -- public/cast <lift> diver surgeon
python tools/soldiers/cast/make.py <lift> public/soldiers/rifleman.glb public/cast diver surgeon
python tools/halves.py
```

1. `lift.py` stands the model upright in metres, closes seams and saves three levels of detail. Every level has its own weights, so the far one still has its coat. `relief.py` bakes the 700,000 triangles of the astronaut into a normal map for 46,000. His suit came in one flat orange, so `fold.py` paints folds, seams with their stitches, wear and dirt on it. It knows for every texel which point of the body it shows, so a fold runs on across the seams of the picture.
2. `bind.py` turns the body into solid voxels of 14 mm. The weight of a bone at a point falls with the way from the bone to the point _through the solid_. A sleeve never follows the ribs beside it, and clothes that are open below or made of two layers need no repair. This is geodesic voxel binding (Dionne and de Lasa, 2013).
3. Joints are written down by eye in `cast.json`, then moved to the middle of the limb around them. The body is brought into the T-pose of the shared skeleton with them. The surgeon was modelled with a hand on his hip and his head turned away. Both are taken out in this step.
4. Everybody gets the hands of the first soldier, because his 30 finger bones and every grip already fit. The source's own hands are cut off inside the cuff.
5. `extra.py` makes what the sources lack: goggles and scarf for the aviator, the gas mask of the surveyor under the watchman's hood.
6. `skirt` in `make.py` hangs cloth on lines of bones around the hips. Every corner takes its weight from two neighbouring lines and two pieces of each, so it never needs more than four bones.

`show.py` makes `public/cast/show.bin` from Kimodo takes: the last steps of a walk, two gestures (`greet`, `more`), and the part of a calm stand whose end is most like its start, melted into a loop. `show.json` names the take for each. `portraits.ts` draws the small pictures of the menu from the test bench.

The pictures are WebP at quality 88 for colour, 92 for relief and 85 for shade, roughness and metal, and they stay at that. At 84, 82 and 80 the six bodies are 3.9 MB smaller and hard to tell apart, but the look comes before the size. None of them is loaded before the title: a body is fetched, with its small pictures, the first time somebody who wears it has to be drawn, and the character screen adds the full pictures to the one it shows.

## Cloth

Each line is a chain of points with fixed distances. They fall, are slowed by air, are pulled a little to the shape the tailor gave them (`hold`), and are kept out of thighs and shins. Neighbouring lines may come closer but not drift apart by more than 6 percent. Scarf ends are kept in front of the chest instead (`face`). A jump of more than 1.2 m, such as a new life, sets the cloth down in its rest shape.

One coat takes about 0.03 ms for a frame in Node (watchman 11 lines, surgeon 12, aviator 14).

## Traps

- The inner side of double cloth has to go. Two layers a few millimetres apart cross as soon as they swing, and the dark inside shows through in patches.
- Close seams before simplifying, otherwise both sides of a seam simplify on their own and the coat gets cracks.
- Where a strap lies on a suit, a baked relief points into the body and a baked shade is black. Nobody sees it until an arm goes up. `fold.py` makes such a relief flat, and `shaded` in `make.py` takes the shade from the nearest visible place. The watchman and the surgeon keep theirs (`hidden: 0`), because the dark inside of a hood is right.
- Names in our GLSL must not match `w[A-Z]...`, see `docs/soldiers.md`. `worn.ts` uses `y`.
- The glowing eyepieces are traced in the space of the first soldier's head. `Seat` moves that space under the watchman's hood.
- Files of the cast lie in `public/cast/`, two levels deep like the other models. `loadOwnModel` works out the folder of the full pictures from that.
- `mixPose` and `fitHips` change the pose they are given. The parade keeps the played pose and the drawn pose apart, otherwise the figure rises a little with every clip.

## Known gaps

- The source pictures are 1024 wide. Up close the weave, grain and rain of `worn.ts` carry the detail.
- The mitten of the real diving dress became a glove with five fingers, so that he can pull a trigger.
- Coats do not collide with the ground in any other way than staying above it, and not with walls.
