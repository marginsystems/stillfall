# Gadgets: D-9 Ripper and Toolbox

`loadGadgets` in `src/view/gadgets/index.ts` returns the `Gadgets` of the contract. The simulation lives in `src/sim/gadgets.ts`.

## Files

| File | Role |
| --- | --- |
| `index.ts` | Loads the models, lights them and wires the contract. |
| `kit.ts` | The five tools in `variant` order, with grip point, turn, held scale and weight. |
| `models.ts` | Assembles the launcher and the toolbox from the GLBs. |
| `grips.ts` | Grip tables handed to `createReach` from `src/view/arms`. |
| `moves.ts` | Hip, sprint and aim poses, recoil, camera kick, throw path and reload keys. |
| `motion.ts` | Per-frame pose of the held gadget. Pure logic. |
| `rig.ts` | Places model, parts and hands. No materials, so tests run it in Node. |
| `flight.ts` | Pure helpers for flight: orientation, tumble, trail history, cooling and sinking. |
| `flyers.ts` | Pooled projectile meshes. |
| `effects.ts`, `shaders.ts`, `impacts.ts` | Sparks, trails, halos, flashes, rings, slashes and dust. |

## Models

| File | What | Size | Triangles |
| --- | --- | --- | --- |
| `wrench.glb` | Variant 0, red monkey wrench | 50 cm | 9,000 |
| `sledge.glb` | Variant 1, club hammer | 50 cm | 9,000 |
| `cutters.glb` | Variant 2, aviation snips | 52 cm | 9,000 |
| `pliers.glb` | Variant 3, combination pliers | 42 cm | 9,000 |
| `pan.glb` | Variant 4, frying pan | 55 cm | 7,000 |
| `driver.glb` | Impact wrench, the launcher body | 40 cm | 16,000 |
| `gear.glb` | Spur gear on the launcher's right flank | 7 cm | 5,000 |
| `ripper.glb` | Launcher frame, magazine spindle with cap and dial, brass spacer, charging lever and ram | 0.85 m | 27,000 |
| `blade.glb` | 28 tooth saw blade | 38 cm | 2,700 |
| `knife.glb` | The knife, see [knife.md](knife.md) | 32 cm | 22,000 |

Every model has one 1024 base colour, normal and occlusion-roughness-metal set in WebP. The blade's windows are cut with an alpha mask. The whole folder is about 5.7 MB.

### Look

The launcher is a sawmill machine from around 1970: black enamel worn to brass, aged brass clamps and slotted brass screws, ground steel blades with bright worn teeth and a faint heat tint. Nothing on it is orange or red, because in the trailer it read as a plastic toy. The only accent is a cream dial on the magazine whose hand turns with the blade.

- The stack is five thin blades with brass spacers between them. `THIN` in `models.ts` flattens the blades to 60 percent, and each spacer undoes the scale of the blade it hangs on.
- The dial's hand makes one turn for five turns of the blade (`DIAL_GEAR`). The number has to divide 100, because the blade's angle wraps after 100 turns and the hand would jump.
- The dial's hand lies upright in `ripper.glb` and is laid onto the dial at load: `pointer` in `models.ts` builds the same frame from the `dial` extra that `dial_frame` in `ripper.py` used for the face. In the shipped model the hand turns 2.3 mm above the enamel. `node tools/bench.ts gadgets saw-dial` shows it close up.
- The cap of the magazine is engraved by its own atlas cell, laid out in polar coordinates, with the maker's name on the side that faces the player.
- Lettering on the blades runs clockwise with its tops outward. The other way round it is mirrored on the upper face, which is the one the player sees.
- The blades use the `turned` finish described in `docs/arms.md`.
- The pan is seasoned cast iron: smooth, brown-black, not metallic inside, with a polished rim. Its reflections run at half strength, or the storm turns it navy.

## Rebuilding

```bash
bash tools/bpy-setup.sh
bash tools/gadgets/build.sh                  # everything
/tmp/bake/bin/python tools/gadgets/ripper.py # only frame and blade
/tmp/bake/bin/python tools/gadgets/repaint.py pan # repaint a freshly converted tool
node tools/gadgets/bake.ts                   # only refit the grips
python3 tools/halves.py                      # small copies of new pictures, build.sh does it at its end
```

`tools/gadgets/stage.py` fetches and verifies a pinned NVIDIA SimReady package and reads its visible meshes and OmniPBR inputs with `usd-core`, which `build.sh` installs into `/tmp/usd` because the Blender wheel ships no `pxr`. `convert_warehouse.py` orients the mesh (long axis +Y with the head up, thin axis Z; for cutters and pliers the head is the end with the faces whose SimReady material name contains `__metal__`), scales it, packs several texture sets or UDIM tiles into one atlas, decimates in Blender and writes previews to `work/gadgets-look/`. `repaint.py` then replaces the three maps of each tool: worn edges from the true distance to the nearest sharp edge, dirt, grain of the hickory handle, seasoning of the pan. It marks the file and refuses to paint it twice, since it reads the original maps. Convert the tool again before changing its paint.

## First person

- The arms are a second, separately loaded copy of `public/arms/arms.glb`, because `loadArms` takes over the cached scene.
- One `Reach` instance holds both gadgets. The launcher is registered as `carbine` and the toolbox as `pistol`. Each tool has its own take and borrows one part slot so its fingers fit only that tool.
- Sway, bob, breathing, landing and draw come from the arms' `createMotion`, taken as an offset from its hip pose. Recoil, aim, sprint and reload are the gadgets' own.
- Changing between tools and launcher puts the old one away with the same drop as the guns. The launcher stands 0.24 m above its origin and would be seen early, so a tool has only the first fifth of `draw` to leave. Between a gun and a gadget two rigs are involved. `game/swap.ts` lets the old one drop first (`leave` runs from 0 to 1) and only then shows the other one, whose `draw` is stretched over the rest of the time, so it rises from below the picture. The recoil of both rigs moves the camera, so the view does not jump back when the weapon is changed right after a shot.
- The launcher's live blade is 30 cm across and sits on a head canted 20 degrees and tilted 13 degrees toward the eye, so its face reads from the hip. Spare blades on the stack are 23 cm. A fired blade grows to 38 cm within 0.08 s.
- After a shot the bottom blade of the stack slides into the jaws between 0.14 and 0.36 s. The stack always shows the rounds left.
- Reload (2.2 s): the left hand takes the side handle at 0.14, lifts the stack at 0.15, swaps it off screen at 0.355, seats it at 0.575 and racks the lever from 0.74 to 0.84.
- The throw lasts 0.48 s. The simulation releases the tool on the click, so the hand starts at once: up and over by 0.07 s, across and down by 0.17 s, and the next tool rises from below after 0.23 s. Only the right arm is shown. Aiming cocks the tool back.
- The empty hand follows through in line with the forearm, palm down and open toward the target. The angles in `THROW` up to 0.21 s were solved for all five tools at once with `bendOf` from `tools/arms/wrist.ts`: bent towards the palm by 19 degrees at most and sideways by 10, against 49 and 23 before, when the hand hung limp from the wrist. `test/gadgets-view.test.ts` measures frames 3 to 9 of every throw. The fingers let go within the first 0.05 s, three frames: `settle` in the stance shortens the blend of the arm to `LET_GO` (0.05 s) while the throw runs, because the usual 0.12 s left them 73 percent closed in the third frame. A test wants the hand at least 60 percent open by then. The marks from 0.23 s on also place the empty hand and the start of the reload, so they stay as they are.
- Held tools are drawn at 80 to 90 percent so their heads stay in frame. In flight they have full size.
- A shot drives the launcher 9 cm back and 0.09 rad up. Camera kick peaks at 0.018 rad pitch and 0.016 rad roll for the launcher, and 0.010 and 0.013 rad for a throw.
- Everything under `root` is on `ARMS_LAYER` with shadows off, lit by `world.light` and the arms' `createLook`.

## Projectiles

- 24 blades and five copies of each tool are created at load in the group `gadget flyers` on layer 0. They cast shadows and are lit by `world.light`.
- Live blades fly banked and slightly tipped toward the shooter, as cold steel with a faint rim of light, a ribbon streak along their real path and sparks shed from the rim. A ricochet is detected from the change of heading: the bank flips and the blade wobbles. Spent blades tumble and cool.
- Tools tumble end over end about a canted axis, slow down after they hit, settle flat and sink into the ground over the last 0.8 s of their 6 s rest.
- All effects advance with `frame.dt`. In slow motion streaks shorten and blades spin faster per simulated second so the teeth stay readable.

| Impact | Added on top of the game's own effect |
| --- | --- |
| Saw ricochet | About 180 sparks, a flash, a ring on the surface, a slash and dust |
| Saw on armor | A sustained grinding shower |
| Saw on flesh | A red slash and a spray of drops |
| Tool on a body | Two expanding rings, short streaks and a puff of dust |
| Hard tool hit | A ring on the surface, dust, and sparks or grit by surface |

## Checks

- The wrist drifts 0.000 mm against the launcher over 60 frames of walking and recoil.
- All five fingers touch on every tool and on the foregrip and magazine handle, mostly pressed 0.3 mm in. The thumb on the pliers sinks 6 mm into the second handle. The right index finger rests 8 mm off the launcher's trigger until it is pulled, and the little finger stays 19 mm off the charging lever.

- `node --test test/gadgets-view.test.ts`
- `node tools/bench.ts gadgets [filter] 800x450` captures held poses, the throw, the reload, flight and impacts.

## Traps

- The baked grips in `public/gadgets/grips.json` notice a changed grip but not a changed mesh. Rerun `bake.ts` after rebuilding a model.
- The marks and the `held`, `spare`, `pitch`, `cant` and `tilt` extras in `ripper.glb` drive the assembly. `HELD_SCALE` in `flight.ts` must match `HELD` in `ripper.py`.
