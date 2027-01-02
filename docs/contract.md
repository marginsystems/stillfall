# Contract between the parts

## Space

Metres, y up. The outdoor ground of the playable area is flat at y = 0. `level.half` is the half size of the square playable area around the origin.

`yaw` is a turn about +y in radians, the same as `Object3D.rotation.y`. Yaw 0 looks along -z, yaw +PI/2 looks along -x. Forward is `(-sin(yaw), 0, -cos(yaw))`. `pitch` is positive looking up.

## Level (`src/sim/level.ts`, data in `public/world/level.json`)

- `Solid`: a box with centre `c`, half extents `h`, turned by `yaw` about y. Default blocks movement and bullets. `only: 'move'` blocks only bodies (railings, map edge, invisible walls). `only: 'shoot'` blocks only bullets. Stairs are stacks of boxes with a rise of at most 0.3 m. Doorways are at least 1.3 m wide and 2.2 m high. Bodies are cylinders of radius 0.35 m and height 1.8 m, and step up 0.42 m.
- `Pane`: a vertical breakable glass rectangle centred at `c`, width `w` along its local x, height `h`. Leave the opening free of solids.
- `Hazard`: an explosive upright cylinder standing on `at`. Not repeated in `solids`.
- `Room`: an indoor volume, used for shelter from rain, reverb and exposure.
- `Spawn`, `Spot`: `at` is on the floor. A `cover` spot is where a body crouches behind cover, facing `yaw` toward the threat. A `perch` is a raised or window position for marksmen. `roam` spots are places worth walking to, indoors and outdoors.
- `Puddle`: an ellipse of standing water at y = 0.
- `Lamp`: a practical light, for reference by effects.
- `sun`: unit vector toward the sun.
- `opening`: the first spawn of the player, the hero shot. `boss`: where the warden enters, unless the player can see that place.

## Frame

`dt` is world seconds this frame (slowed in bullet time), `real` is unscaled seconds, `time` is accumulated world seconds, `slow` is 0 in normal time and 1 in full bullet time.

## Modules

| Entry | Export | Type |
| --- | --- | --- |
| `src/view/world/index.ts` | `loadWorld` | `LoadWorld` |
| `src/view/soldiers/index.ts` | `loadSoldiers` | `LoadSoldiers` |
| `src/view/arms/index.ts` | `loadArms` | `LoadArms` |
| `src/view/gadgets/index.ts` | `loadGadgets` | `LoadGadgets` |
| `src/view/fx/index.ts` | `loadEffects` | `LoadEffects` |
| `src/view/render/index.ts` | `createStage` | `CreateStage` |
| `src/audio/index.ts` | `loadSound`, `renderTape` | `LoadSound`, `RenderTape` |

## World

`loadWorld` adds all static geometry, the sky (`scene.background`, `scene.environment`), the sun and any other lights to `scene`. Every light has `layers.enableAll()`.

It takes `progress`, `arrived` (called when its last file is in) and `quick` (small pictures first, see `docs/world.md`). `refine` then brings the full pictures of a quick world, those of the ground alone with `true`. The other loaders take the world or the promise of it, and wait for it themselves once their own files are in.

Soldiers, arms and gadgets start with what the title shows and the player holds first. Their `bring` (and `scopes` of the arms) fetches the rest and returns an `Arrival`: the new objects, which `Stage.introduce` draws out of sight, and `seen`, to call after that. `whole` as the third argument loads everything at once, for benches and staged takes. See Late parts in `docs/render.md`.

- `light(object)` patches the `MeshStandardMaterial`s below `object` so they take their indirect light from the baked probes and cast and receive sun shadows. It keeps an existing `onBeforeCompile`. Call it once per object after its materials are final.
- `ambient(at, out)` is the average indirect radiance at a point, linear.
- `shelter(at)` is 0 outdoors and 1 indoors.
- `setPane` and `setHazard` show or hide the intact object.
- `prepare` runs once per frame before the main pass: follows the camera with the shadow frustum and renders planar reflections. It must leave the render target as it found it.

## Soldiers

`update` gets every soldier that should be visible. Unknown ids appear, missing ids disappear. `pos` is at the feet. `vel` is in world m/s. `crouch` and `aim` run 0..1. `reload` is -1 when not reloading, else 0..1. `die` is called once before the pose reports `alive: false`. `force` is about 1 for a carbine round, 2.5 for a sniper round, 5 for a blast. `dir` is the travel direction of the round. `brisk` asks for a fall that reads within about a second, for the bullet camera. `joint` gives a world position for effects and the bullet camera. `bore`, called before `die`, opens a hole through that body part and returns where it enters and leaves, aimed at `toward` when given; `bored` then gives its centre and direction as the body moves. `regulator` gives the place and the outward direction of the brass clock on a custodian's chest, also just after his death, and false for anyone without one. A pose marked `ghost` is the player's own body, seen only in shadows and reflections. `pace` scales the speed of one body's animation. `look` names somebody of the cast (`src/sim/cast.ts`) to be drawn as, see `docs/cast.md`; without it the kind and the team decide.

`parade` is the one figure on the character screen. `show` lets somebody step in at a place, `update` runs in real time while the world stands still, `clear` takes the figure away.

## Arms

`root` is in the main scene with every mesh on `ARMS_LAYER`. `camera` is the camera the arms are drawn with; the stage clears depth and draws `ARMS_LAYER` with it after the world. `Arms.update` places `root` and `camera` from `frame.camera`.

`aim`, `sprint`, `crouch` run 0..1. `speed` is m/s. `turnX`, `turnY` are look deltas in radians this frame. `reload` and `cycle` (working the bolt) are -1 when idle, else 0..1. `draw` runs 0..1 while raising a weapon and is 1 when ready. `charge` is how much stopped time is left, 0..1, for the clock on the player's wrist. `kick` returns the view kick in radians (x pitch up, y yaw, z roll) for the game to add to the camera. `muzzle` and `eject` return world positions that line up on screen with the drawn weapon as seen by `frame.camera`. `wear` puts the sleeves and gloves of somebody of the cast on the arms.

## Gadgets

`Gadgets` draws the saw launcher and the thrown tools. `hold` places the first-person view like `Arms.update`, with `weapon` null while a gun is held. `variant` is the tool that leaves next. `fly` gets every projectile in the air or on the ground; `rest` counts seconds since it stopped. `bothHands` in `src/game/carry.ts` puts both roots under one parent and hands the stage whichever camera is in use.

## Effects

`rounds` is called every frame with all live rounds. `hero` marks the round the bullet camera follows. `own` marks the player's shot. `pierce` plays where a round passes through a body; `held` says the bullet camera is watching up close. `regulator` plays the clock on a custodian's chest bursting when the player kills him; `facing` points out of the chest, `dir` is the way the shot travelled.

## Stage

`createStage` makes the renderer, scene and camera (near 0.05, far 3000, fov 62 vertical). `draw` calls `world.prepare`, renders the world (layers 0 and `UNMIRRORED_LAYER`) into a half float target with up to 4x MSAA, as the hardware allows, clears depth, renders `ARMS_LAYER` with `arms.camera` unless hidden, then post processes to the canvas. `Look` values run 0..1 except `focus` in metres and `exposure` as a multiplier (1 is neutral).

## Private assets

Files under the ignored `private/` folder are served at `local/...` when present. Check `hasLocal()` in `src/view/assets.ts`.
