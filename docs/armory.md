# The armory

A menu of its own where players turn their weapons in 3D and choose the parts they have earned. It opens from the title, the pause screen and the match over screen. Escape and Back close it.

| File                                 | What it holds                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `src/game/outfit.ts`                 | The choice: which parts on which weapon, and which rifle is carried. Saved under `stillfall.outfit` beside the settings |
| `src/game/armory.ts`                 | The door: loads the armory when it is opened first, hands the canvas over and back                                      |
| `src/view/armory/turn.ts`            | Turning, momentum, closeness and the swing to a mount. No Three.js, tested                                              |
| `src/view/armory/frame.ts`           | How close the camera stands, so that the weapon fills the free room. Springs for a new window size. Tested              |
| `src/view/armory/gun.ts`, `slide.ts` | The weapon on show, and how parts slide on and off                                                                      |
| `src/view/armory/bench.ts`           | The second scene: light, picture of the workshop, the last pass to the screen                                           |
| `src/ui/armory/`                     | The menu: weapons, mounts, parts, finishes, numbers, level. `stock.ts` lists what opens at which level                  |
| `src/lab/armory.ts`                  | The test bench. `?level=7` sets the level                                                                               |
| `tools/armory/backdrop.py`           | The workshop picture                                                                                                    |
| `tools/armory/film.ts`               | Films turning, choosing and swapping at an even rate                                                                    |
| `tools/armory/swatches.ts`           | The little pictures on the tiles of the finishes                                                                        |
| `tools/armory/visit.ts`              | Opens and closes the armory in the built game, by keyboard and by mouse. The third word gives the player points         |

## Plugging parts and levels in

- `RACKS` in `src/game/armory.ts` says who makes the parts of which mounts, for example `{ mounts: ['optic'], load }`. `load` runs when the armory is opened first and gives an object with `hang(arm, root, fit)`. A mount without a rack is not offered, so nobody is shown a part that has no model.
- `createDoor` in `main.ts` takes `progress`, which gives `{ level, points, from, to }`. There `from` and `to` are the points at which this level began and the next one opens. Without it everybody stands at level 1. Call `door.refresh()` whenever it changes: it puts the allowed parts on the player, too.

`hang` works on a clone of the weapon. It is called many times with any fit, `{}` brings the plain weapon back, and it must ignore parts of other mounts. It may not set up the light of the town on the materials, because the armory puts its own light on.

The rifles and their levels stand in `RIFLES` in `src/sim/fittings.ts`. They share slot 2: all of them stand in the row, and a button says which one is carried. The models that are not loaded with the game come with `arms.bring(id)` when the armory is opened first.

The rack of muzzle, grip and magazine (`createFittings`) also folds the iron sights under a scope. The bench compares the pose of every node before and after `hang` and lets the difference glide, so a hanger may simply set the new pose.

## The choice

- `outfitNow()` gives what the player wants. It may hold parts that are still locked for them, so pass it through `permitted(outfit, level)` before it counts.
- `onOutfit(listener)` tells about every change and returns the way to stop listening.
- `restore(text)` takes a saved choice from elsewhere. Anything unknown in it is dropped, never an error.
- `welcome(level)` fits the first scope that opens for a rifle or the pistol, once for each, and only when the player has not chosen one. Taking it off again stays. `door.refresh()` calls it and returns the line to show, or an empty one.
- A locked part is only looked at. It is held by the menu, never by `outfit.ts`, so it cannot be saved by mistake. The same holds for a locked finish.
- A finish is kept beside the parts, in `finishes`, and never goes to the match server. `finishedAt(finishesNow(), level)` gives the ones that count. See `finishes.md`.
- The choice has a key of its own. `main.ts` writes the whole settings object at every change and would overwrite a field it does not know.

## The picture

- The game's renderer draws it, so there is no second WebGL context and the textures of the weapons are not loaded twice. The weapon is a clone of the one in the hands with copies of its materials. The originals carry the light of the town and the shade of the fingers.
- A copy of a material shares its textures. It loses `onBeforeCompile`, which is wanted here: the armory puts its own light on.
- The weapon goes to its own target with 4 samples per pixel. The last pass lays it over the workshop picture, which is already blurred by the lens of Blender's camera. It gets softer the closer the weapon comes.
- `bench.webp` has 1920 by 1080 pixels and weighs 19 kB, because everything in it is out of focus. The last pass adds half a step of noise against bands.
- The town is not drawn while the armory is open, and a match against bots stands still.
- On closing, the game draws one frame in the same task. Otherwise the workshop would stay behind the pause screen.

## The room for the weapon

- `measure()` in `src/ui/armory/index.ts` finds the free room between the columns, the head and the row of weapons in px. `frameOf` puts the measured box of the weapon, with the parts it wears, into that room as its first view shows it.
- Scale and centre are springs in px. When the window changes, the weapon keeps its place on the screen and glides to the new one.
- Open Web Arcade draws its menu button over the game, 30 x 30 px at left 8 and top 8. Nothing to read or press may reach into the first 44 px from both edges, so the head starts at 52 px.

## Motion

- Everything in 3D runs on the springs of `src/view/arms/spring.ts`, which are exact for any step, so a slow computer sees the same motion.
- A part travels along its way (`WAYS` in `gun.ts`) in about a third of a second and dissolves in over the first half. The click sounds when it is 5 percent from its seat.
- What `hang` took away is drawn on as a ghost that travels off. Parts are compared by their geometry, so a hanger may rebuild all parts at every call and only the changed one moves.
- After 4 seconds without a touch the weapon sways by itself, by about 23 degrees to each side and less at a mount. A full turn showed its thin end for a third of the time. With `prefers-reduced-motion` it stands still.

## Rebuilding the workshop picture

```bash
blender -b -P tools/armory/backdrop.py -- public/armory/bench.webp 1920 110
```

It takes about 100 seconds on 8 processor cores and downloads its models from Poly Haven. Sources are listed in `credits-armory.md`.
