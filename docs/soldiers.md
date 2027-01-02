# Soldiers

`loadSoldiers` in `src/view/soldiers/index.ts` draws every soldier and plays its animation.

## Files

| File                                                                         | Role                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                                                   | Loading, spawning and removing soldiers, copying poses to Three.js bones.                                        |
| `looks.ts`                                                                   | Bodies, per-team materials, contact shadow.                                                                      |
| `animator.ts`                                                                | One soldier's state: facing, aim, reload, death, joints and muzzle. No rendering, so tests run it in Node.       |
| `gait.ts`                                                                    | Locomotion blend, lower body facing, turning in place.                                                           |
| `motion.ts`                                                                  | Reads `motion.bin`, samples and mixes poses.                                                                     |
| `rig.ts`, `skeleton.ts`                                                      | Forward kinematics and two-bone IK on the shared skeleton.                                                       |
| `hold.ts`, `drop.ts`                                                         | Where the gun sits, both hands on it, and the gun falling on death.                                              |
| `react.ts`                                                                   | Hit flinches and the choice of death.                                                                            |
| `feet.ts`                                                                    | Holds feet still while standing and settling, steps them back under the body, keeps soles above the floor.       |
| `skid.ts`                                                                    | The pose of a slide, laid over the cycle. See `docs/slide.md`.                                                   |
| `inertia.ts`                                                                 | Carries the difference across a sudden change of state and eases it out.                                         |
| `poise.ts`                                                                   | Lean into acceleration and turns, breathing, idle glances, the head leading turns.                               |
| `fall.ts`                                                                    | What killed him, the locked moment, how long a clip stands before it gives way, start points and mirrored falls. |
| `regulator.ts`, `regulator-shade.ts`, `dial.ts`, `clock.ts`, `regulators.ts` | The brass chronometer on the chest: shape, shader, printed dial, running and fading, instancing.                 |
| `surface.ts`, `sewn.ts`                                                      | What cloth, leather, rubber and brass do in light and rain. Panels, seams and stitches of the custodians.        |
| `lenses.ts`                                                                  | Glass eyepieces with a filament behind them.                                                                     |
| `warden.ts`, `plates.ts`, `hug.ts`, `armour-shade.ts`, `steam.ts`            | The Warden's armour, tanks and visor, built in code around his body.                                             |
| `solids.ts`                                                                  | Turned parts, bevelled blocks, straps and tubes shared by the clock and the armour.                              |
| `refine.ts`, `thin.ts`                                                       | The rounder close-up body and the light body for far away.                                                       |
| `ease.ts`, `measure.ts`                                                      | Smoothing helpers. Foot slip measurement shared by the lab and the tests.                                        |

## Bodies

Every body shares one skeleton of 52 bones with Mixamo names: 22 body bones and 30 finger bones. All bones rest with identity rotation in a T-pose facing +z, so the same local rotations play on every body. The animator turns the body half a turn to face -z at yaw 0.

| Body     | Height | Triangles                           | Draw calls                     | Maps                                                                        |
| -------- | ------ | ----------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| rifleman | 1.82 m | 19,262                              | 3 (body, lenses, bands)        | 3072 x 2048 atlas of six 1024 sets: base, normal, occlusion/roughness/metal |
| marksman | 1.82 m | 11,927                              | 4 (adds the cape)              | same, plus a 2048 x 1024 cape sheet                                         |
| warden   | 2.2 m  | 8,219 left of the body, plus armour | 4 (body, visor, armour, tanks) | same, tank maps dropped by `slim.py`                                        |

Team 1 swaps in `rifleman1.webp`, `marksman1.webp` or `warden1.webp`. All three are written by `tools/soldiers/repaint.py`, their alpha carries the surface class. Team 0 wears pale cyan arm bands, team 1 has amber lenses and a regulator. The warden is always dressed as a custodian, carries its gun 25 percent larger, chooses gaits as if moving at 60 percent speed and flinches a third as much.

`tools/soldiers/body.py` reads the source GLBs directly with NumPy. Blender's importer breaks both sanyaork rigs: the OZK suit keeps wrists and feet under separate IK roots, and the heavy rig has non-uniform scale in its bind matrices and 3,358 unweighted armour vertices.

## The regulator

Every custodian wears a brass chronometer of 10 cm on the chest harness, the Warden one of 18 cm under his helmet. `regulator.ts` models it in code: turned housing, knurled bezel, crown and bow, domed glass, leather pad, straps and a ribbed hose to the mask. `dial.ts` draws the enamel dial once into a canvas (Roman numerals, IIII for four, small seconds). All regulators of a kind share two instanced meshes, near and far, so the whole squad costs at most two draw calls per pass for each kind that is in view.

- The time is 7:42, give or take two minutes from man to man. The second hand beats five times a second and goes round in 6 s, ten times faster than a real one, because a real one looks stopped in a fight. Minute and hour hand follow in the true ratio.
- In stopped time (`frame.slow` above 0.5) the hands of the living stand still.
- When he dies the hands stop where they are. The light follows a filament: a flash of 0.05 s, then three quarters fall with a time constant of 0.1 s and the rest with 0.5 s. The lenses and the tanks use the same value.
- `regulator(id, at, facing)` gives the middle of the dial and the way it faces, and false for anyone without a regulator. Called for a dead man it also breaks the clock: the glass is gone, the enamel is cracked, the hands hang.

## Surfaces

`surface.ts` splits a body into cloth, leather, rubber and brass. Custodian textures carry the class in their alpha channel, the other bodies get it from the atlas cell and the rest position.

- Cloth has roughness 0.58 to 0.84, half the specular colour and a soft sheen. Only rubber, glass, brass and wet leather may shine. Custodians looked like wet plastic before that.
- Weave, creases, stitches and seams are computed from the standing body (`sP`), not painted. A texture has 1 mm per pixel there and turns to blocks in the bullet camera.
- `repaint.py` paints custodian cloth as plain canvas. `sewn.ts` dyes the sleeves, the yoke and the outer legs oxblood, the hood dark, and sews them. It also sews the gloves.
- Boots and trouser legs carry mud up to about 25 cm.
- `GRAZE` adds light at flat angles in the shade. Without it a custodian is a black hole at 20 m.

## The Warden

`armourGeometry` wraps plates around hulls measured from his body, so they fit without modelling by hand. The helmet, breastplate, shoulders, greaves, belt, tanks and pipes are one mesh and replace the old `tanks`, `coolant` and `lens` pieces of `warden.glb`, so he costs no extra draw call. Dome, breastplate, upper shoulder plates, greaves and tank caps are oxblood enamel, the other plates bare steel, the bands brass. Paint that changes in patches looks like camouflage. The visor slit gets 2.4 times brighter between 3 and 14 m, where it is only a few pixels high.

`tankMaterial` follows the eye ray through the cylinder: liquid with a level that stays flat when he leans, bubbles in three layers and a glowing rod. `steam.ts` draws puffs from the valves and the muzzle of the heavy gun.

`hug.ts` gives belts and side straps the skin weights of the nearest body vertices. Plates hang on one bone each.

## Levels of detail

`STEPS` in `index.ts` switches by distance times the tangent of half the field of view, with 6 percent hysteresis, so a zoomed bullet camera gets the fine level. Main and shadow passes use the same level.

| Level  | From (60 degrees) | Body   | Regulator | Armour |
| ------ | ----------------- | ------ | --------- | ------ |
| near   | 0 m               | 47,656 | 8,600     | 74,896 |
| middle | 6 m               | 18,371 | 8,600     | 52,822 |
| far    | 25 m              | 6,067  | 2,955     | 7,679  |

The table shows triangles of a rifleman, his regulator and the Warden's armour. A marksman has 25,676, 8,631 and 3,926. Both switches move the surface by less than a pixel at 1080p, worked out from edge length and cell size. Checked in the game with two pictures from one camera at one instant, approached once from inside and once from outside, against a control pair with the same level. Rain and muzzle flash alone change a crop by 2.7 to 5.3 of 255 on average. The switch adds 0.3 to 1.0 at most: custodian at 6 m 3.2 against 3.3, at 25 m 5.4 against 4.7, Warden at 6 m 6.3 against 5.3, at 25 m 4.7 against 4.8. The level and the clock instances are chosen when the scene is drawn (`dress` in `index.ts`), not in `update`: the game places the camera after the soldiers' update, so the first frame after a hard cut to the bullet camera would show the level of the frame before.

`refine` rounds long edges of hood, shoulders, sleeves and hoses. `thin` merges vertices that lie in one cell, belong to the same bone, the same patch of texture and the same part.

## Weapons

`public/soldiers/guns.glb` holds `carbine`, `repeater` and `sniper` (6,000 triangles each, reduced from the first-person models) and `pistol` and `heavy` (3,900 each). Each node's extras give `muzzle`, `sight`, `fore`, `mag`, `lo` and `hi`.

The gun leads and both arms follow with two-bone IK. Clips carry a gun transform relative to the chest. When aiming, the gun is turned exactly onto (yaw, pitch) and pulled in if a hand could not reach. Half of the wrist twist goes to the forearm. The pistol is placed procedurally in front of the chest, with its own two-handed grip. The heavy gun rides a little lower.

## Motion

`motion.bin`: `SFM1`, a uint32 header length, JSON, then three sections one after another, each holding every frame in turn: 6 float32 per frame (hips, gun position), then 23 x 4 int16 per frame (local rotations and gun rotation), then 3 int16 per frame (left and right foot contact, left hand hold). Keys are interpolated with Catmull-Rom splines, so slow motion stays smooth.

`private/soldiers/motion.bin` (set A, Mixamo with some Kimodo takes) is used when `hasLocal()` and the file exists. Otherwise `public/soldiers/motion.bin` (set B). Both have the same 47 required clips:

- `idle`, `idle_aim`, `crouch_idle`, `crouch_aim`
- `walk_*`, `run_*`, `crouch_*` for `f fl l bl b br r fr`, and `sprint_f`
- `turn_l`, `turn_r`, `reload`, `reload_crouch`
- `hit_f`, `hit_b`, `hit_l`, `hit_r` (additive)
- `die_front`, `die_front2`, `die_back`, `die_left`, `die_right`, `die_head`, `die_head_back`, `die_crouch`, `die_run`, `die_blast`

Names of hits and deaths say where the shot came from.

Optional clips: `<name>@2`, `<name>@3` and so on are alternatives to a death or hit, and `hit_hard` is a heavier flinch for gut hits and hard chest hits. A death alternative is chosen by soldier id, a hit alternative in turn. A set without them plays the required clip. Set A has 71 clips in all and set B 69. Eight of them in each set are the falls in `SPECIAL` (`react.ts`).

### Behaviour

- Cycles are 32 frames with the left foot landing at phase 0.05. Playback rate is ground speed over the blended stride length.
- The lower body picks the clip direction nearest a partial turn toward travel and then faces so that travel lies exactly on that clip. This avoids the sliding of half-blended directions. Walk and run switch with hysteresis.
- The spine spreads the remaining yaw and most of the pitch over three bones. Standing soldiers turn in place past 0.8 rad.
- Starts, stops and gait changes ease in on critically damped springs. A start begins mid stance so that one foot swings at once. While braking the stride shortens early. A reversal of direction switches at once and eases the difference out over 0.4 s.
- Feet are pinned in world space while standing and during the last slow steps of a stop or the first of a start. A pinned foot left more than 5 cm from its place steps back there. In steady travel only floor clearance is enforced.
- The trunk leans into acceleration, braking and turns, up to 9 degrees (5 when aiming). The hips shift the other way so the head stays near its hit zone. Idle soldiers breathe and glance around, and the head leads a turn.
- While aiming on the move, the aimed upper body is laid over the cycle and keeps part of the cycle's spine motion.
- `fire` kicks the gun back and up. `hit` layers a directional additive clip, a fast spring push and twist, a small shove of the hips and a jolt of the gun, all depending on the body part.
- `reload` lays the reload's upper body over whatever the legs do. The left hand leaves the fore-end where the clip says so.
- `die` takes the cause from `force` (`causeOf`): up to 2.8 a shot, to 4 a saw, to 4.8 a tool, above that a blast. The body first locks: 0.15 s for a shot, 0.16 s for a saw, 0.10 s for a tool, 0.06 s for a blast. Shoulders and hands tighten, nothing else moves. Then the weight goes out of it. Clips start close to the point where their own knees give way, so nobody dances before the fall.
- Shots fall knees first with the push of the hit in the trunk. A saw folds the body around the cut. A tool snaps the head and takes him off his feet. A blast throws him.
- Every death clip also exists mirrored, except those that belong to one side. The last five falls are not repeated.
- After the lock `die` blends from the current pose over 0.2 s and lets the gun fall. An impact impulse throws the trunk, head and arms along the shot in the first third of a second. Corpses are kept on the floor using surface probes stored in each body. When a wall or a drop lies in the way, another death or a turn of up to 63 degrees is tried, and failing that the travel is shortened. For the bullet camera (`brisk`) slow deaths skip up to 0.7 s of their lead-in and play up to 1.5 times faster. A brisk headshot first holds the body still for 0.12 s of world time, with only a small snap of the head.
- `chooseDeath` also knows eight falls a set may lack (`SPECIAL` in `react.ts`): three more directions of a blast, the saw in the gut, the knife in the back, a leg that gives way to either side and a crouched body thrown back. `known` swaps a missing one for the ordinary fall named beside it. A blast is turned by at most 0.9 rad towards its push.
- `lie.ts` fits the body to the ground. `armsOnFloor` lifts elbows, hands and fingers that would end in it. On stairs it uses the mean of five heights around the hand, so that an arm sliding over an edge does not jump. `slopeAt` probes the floor 0.85 and 1.7 m around the body once; on a flat place it returns null and nothing more is done. On stairs and slopes `layAlong` pitches the whole body along the line from feet to head as it comes down, and the surface probes and the dropped gun use the height under them.
- `roomAlong` finds how far a body can fall one way. It follows the floor in steps of 0.3 m, so a staircase is open both ways, while a drop of more than 0.5 m and a wall end it. One ray along a staircase would hit the next step. A railing ends the way too: shots pass it, so a ray does not see it, but its top edge stands out of the floor. `floorUnder` looks only right under a point and is followed outward in the same steps, so that a body lies on neither a handrail nor a window sill beside it. When the room is short, `kill` may swap the fall: it tries the ones that go along with the shot first, and one against it has to win three times as much room.
- A body that has come down is listed in `landed` for one frame (`hasLanded`). `present.ts` makes a splash there when it lies in water.
- Everything advances on `frame.dt`.

### Bodies that stay

- A body lies as long as `present.ts` sends its pose: 10 seconds from the hit (`LIES`), which is about 8 after the fall, and at most 8 at once (`MOST_BODIES`, the oldest goes first).
- Anyone whose pose no longer comes turns to dust where they are: a body whose time is over, a person who left, a bot that made room. The exceptions are your own shadow body, stand-ins with negative ids and bodies marked `hidden` (in the way of the menu's camera). They go at once.
- `crumble.ts` cuts the surface away along a pattern in rest space within 1.7 s (`TAKES`) and bleaches its edge. The cut is part of every soldier's shader from the start, so nothing is compiled when the first body goes. A body that goes gets its own copy of the materials with its own `uGone`, and the copies use the same programs.
- `dust.ts` draws the grains of all bodies in one call: 620 for each, taken from the vertices, each let go when the cut reaches it. The three waves in `crumbleAt` and in the GLSL of `CRUMBLE` must stay the same. The shader alone adds a speckle of up to 0.07 to roughen the cut. The grains leave it out on purpose: it moves their release by about 0.1 s at most and would need the shader's rounded position for every vertex.
- Both run on `frame.dt`, so held time holds the dust in the air.
- Once the fall, the rifle and the lamp are over (`restsNow`), a body is frozen: no pose, no matrices, no bones sent. What is left each frame are its draw calls, the choice of its level of detail and the entry for the regulator on its chest.
- Online, the death of a fighter has to be told before the snapshot that shows them dead is applied (`step` in `src/net/mirror.ts`). The other way round the fall was lost for 13 of 70 deaths, always between other fighters.

## Measurements

Stride speed in m/s and cycle length in seconds, measured on the 1.82 m body. Set A's directions share one speed and length except `run_f`. Set B's diagonals share those of the cycle they were turned from.

| Gait     | Set A                                                | Set B `f`        | Set B `b`        | Set B `l`        | Set B `r`        |
| -------- | ---------------------------------------------------- | ---------------- | ---------------- | ---------------- | ---------------- |
| `walk`   | 1.82 m/s, 1.00 s                                     | 1.70 m/s, 0.97 s | 1.50 m/s, 0.87 s | 1.87 m/s, 0.87 s | 1.74 m/s, 0.90 s |
| `run`    | 4.10 m/s, 0.70 s forward, 4.55 m/s, 0.57 s otherwise | 3.90 m/s, 0.70 s | 2.76 m/s, 0.53 s | 3.57 m/s, 0.67 s | 2.81 m/s, 0.77 s |
| `crouch` | 1.93 m/s, 1.00 s                                     | 0.97 m/s, 1.17 s | 0.97 m/s, 1.17 s | 0.79 m/s, 1.40 s | 0.84 m/s, 1.30 s |
| `sprint` | 5.30 m/s, 0.60 s                                     | 5.20 m/s, 0.60 s |                  |                  |                  |

Slip of the ball of each planted foot, measured in the runtime at 60 fps over 3 s of steady travel, with no foot pinning. Cells give mean slip in mm/s, 95th percentile in mm/s and the largest drift within one stance in mm. In set A's side walks, slip in mid stance is about 5 mm/s and the peaks come from heel strike and toe-off at the edges of the contact window.

| Case                                  | Set A         | Set B         |
| ------------------------------------- | ------------- | ------------- |
| rifleman walk 1.6 m/s                 | 17 / 83 / 5   | 33 / 111 / 21 |
| rifleman walk 1.6 m/s, 23 degrees off | 17 / 83 / 5   | 33 / 111 / 21 |
| rifleman walk left 1.6 m/s            | 53 / 404 / 22 | 39 / 199 / 17 |
| rifleman walk back 1.6 m/s            | 21 / 104 / 5  | 7 / 38 / 1    |
| rifleman strafe left 2.5 m/s          | 71 / 590 / 30 | 7 / 27 / 1    |
| rifleman strafe right 2.5 m/s         | 12 / 70 / 2   | 13 / 70 / 3   |
| rifleman run 4.2 m/s                  | 9 / 41 / 1    | 14 / 166 / 3  |
| rifleman run back 4.2 m/s             | 7 / 26 / 1    | 11 / 43 / 1   |
| rifleman sprint 5.8 m/s               | 7 / 49 / 2    | 5 / 33 / 1    |
| rifleman crouch 1.4 m/s               | 15 / 102 / 5  | 5 / 30 / 1    |
| rifleman crouch left 1.4 m/s          | 6 / 19 / 2    | 9 / 38 / 3    |
| warden walk 0.96 m/s                  | 32 / 104 / 28 | 29 / 82 / 28  |
| warden strafe left 1.5 m/s            | 76 / 417 / 43 | 60 / 244 / 17 |
| warden run 2.5 m/s                    | 71 / 189 / 31 | 71 / 202 / 32 |

In these cases both hands reached their grips (0 mm short) and soles went at most 5 mm below the floor.

A 9 s course of starts, stops, a strafe reversal and two turns, driven with the acceleration the bots use. Before and after the second animation pass.

| Measure                                              | Set A before | Set A after | Set B before | Set B after |
| ---------------------------------------------------- | ------------ | ----------- | ------------ | ----------- |
| mean joint acceleration, m/s2                        | 19.9         | 15.2        | 15.9         | 13.5        |
| peak joint acceleration, m/s2                        | 371          | 418         | 462          | 289         |
| travel of planted feet, mm                           | 4186         | 2910        | 4215         | 2650        |
| largest head distance from its hit zone, mm          | 118          | 115         | 89           | 91          |
| head travel 0.11 s into a bullet camera headshot, mm | 193          | 13          | 107          | 13          |

In steady poses and gaits the mean head position moved at most 38 mm in set A and 37 mm in set B.

File sizes: `public/soldiers/guns.glb` 5.80 MB, `marksman.glb` 3.73 MB, `marksman1.webp` 0.35 MB, `motion.bin` 0.73 MB, `rifleman.glb` 3.32 MB, `rifleman1.webp` 0.36 MB, `warden.glb` 3.35 MB, `warden1.webp` 0.30 MB, `private/soldiers/motion.bin` 0.72 MB. `public/soldiers` totals 17.9 MB.

## Rebuilding

```bash
bash tools/bpy-setup.sh
bash tools/soldiers/build.sh bodies guns
bash tools/soldiers/build.sh motion
bash tools/soldiers/build.sh private
```

`build.sh` ends with `tools/halves.py`, which writes the half-size copies of new pictures for the quick start (`docs/world.md`, Small pictures first).

Downloads go to `$SOLDIERS_CACHE` (default `/tmp/soldiers-cache`). `guns` reads `public/arms/carbine.glb`, `repeater.glb` and `sniper.glb`, or the folder in `$ARMS_DIR`.

`motion` needs `UAL1_Standard_RM.glb` and `UAL2_Standard_RM.glb` in `$SOLDIERS_CACHE/src` and the Kimodo takes named in `set_b.py` in `$SOLDIERS_CACHE/open/kimodo`, with `prompts.json` mapping each take to its prompt. The raw takes are not shipped; their prompts and seeds are in the header of `motion.bin`. `private` needs the Mixamo FBX files named in `set_a.py` and `extra.py` in `$SOLDIERS_CACHE/fbx`: the Pro Rifle pack as `mx <name>.fbx`, the `mx2` and `mx4` takes and `rifle-hit-to-back.fbx`. `extra.py` then folds the newer Kimodo takes it names into either set and skips any that are missing, and `falls.py` does the same with the falls made for one cause each. Keep that cache outside the repository.

`bodies` runs three scripts: `bodies.py` writes the models and the first custodian colours, `repaint.py <folder that bodies.py wrote> <output> [preview folder] [kind ...]` paints the three uniforms over them, and `slim.py` drops textures of `warden.glb` that the game replaces with shaders. `repaint.py` reads light and dark from the colours that `bodies.py` wrote, so it must not run on its own output.

`tools/soldiers/rest.json` is the reference skeleton written by `bodies.py`. Rebuild both motion sets if it changes.

## Checks

`node tools/bench.ts soldiers [filter] 1280x720 ['&set=b']` captures lineups, grips, gait strips, aim, turns, reloads, hits and every death. The `go-*` shots show starts, stops, curves, reversals, impacts and a bullet camera headshot. The `measure` shot reports foot slip and `flow` reports smoothness and head placement. `test/soldiers.test.ts` covers clip coverage, slip, aim and grip, joints, jumps between frames and deaths.

## Cost

Old and new soldiers in the same world, 1920 x 1080, M4 Max, 90 frames with a full GPU wait, in the order old, new, new, old. Mean frame time in ms.

| Take     | Old        | New        | Draw calls | Triangles            |
| -------- | ---------- | ---------- | ---------- | -------------------- |
| `open`   | 15.4, 14.1 | 14.8, 14.6 | 260 to 262 | 5.12 to 5.28 million |
| `warden` | 18.1, 18.5 | 14.5, 14.3 | 190 to 194 | 4.70 to 4.85 million |
| `live`   | 17.0, 17.1 | 16.5, 15.8 | 319 to 323 | 4.95 to 4.61 million |

Repeats differ by up to 1.3 ms, so `open` is a tie. This has not been measured on an NVIDIA card.

## Work of the processor

A soldier has 52 bones with the fingers, and a match up to 13 skeletons: about 700 of the 1,000 objects in the scene. three.js walks through the whole scene for the reflection, the picture, the transparent things and the weapon, so the root of each skeleton is not `visible`: bones draw nothing, and their places are still worked out. `onceMoved` sends the bones to the graphics card once after they moved, not once for every pass. Bodies have a shadow material of their own, because one that bodies and rifles take turns with makes three.js look for its program again each time.

## Traps

- Three's `skinMatrix` already contains `bindMatrixInverse` and `bindMatrix`. The eye in rest space is `inverse(modelMatrix * skinMatrix) * cameraPosition`. Applying them again turns the glow inside the glass with the soldier. The lab hides it, because nobody is turned there.
- The world patches the same materials later. Names in our GLSL must not match `w[A-Z]...`, and every material needs its own `customProgramCacheKey`. The lab uses a stub world, so a clash shows only in the game build.
- Splitting some triangles and not their neighbours opens cracks as soon as the skin bends. `refine` splits neighbours along the same edge points.
- Bump measured on the standing body explodes where the pose squeezes the surface, for example at the cuffs. `sTight` scales it down.
- Blending two noise scales with a soft mask gives pixel noise. Choose with a step.
- Paint that is switched by noise over a whole plate reads as camouflage. Give each plate one material and let only the edges chip.
- `smoothstep` with the larger edge first is undefined in GLSL. Write `1. - smoothstep(low, high, x)`.
- Lines drawn as level sets of noise close into loops like a map. A second noise has to break them, see `sCrease`.

## Known gaps

- Set B has real cycles for four directions only. Diagonals are the forward or backward cycle turned 45 degrees and are marked `derived`; the runtime steers onto the four real ones, so the chest can twist up to 66 degrees against the hips.
- Set B's upper body on the move is one rifle pose with part of the cycle's spine motion and added counter-rotation. Its sideways and backward runs (about 3 m/s) and crouch (about 0.9 m/s) cycles are slower than gameplay speeds and play 1.2 to 1.8 times faster.
- Set B's backward crouch is the forward cycle reversed, its right hit mirrors the left and its back hit is a bent copy. Its reload borrows only timing and reach from the Mesh2Motion take. Its blast death is a short, stylised knockback.
- Set A's left side walk slips most at toe-off. Its left death mirrors the right one.
- Set A's Mixamo cycles are deeply crouched. Hips were raised and lean reduced, but knees stay bent about 40 degrees in a walking stance. Only the forward run and the sprint are Kimodo takes. They keep the Mixamo carry and elbow directions, so `seat` in `tools/soldiers/takes.py` neither relaxes them nor applies the elbow hints of set B; the other run directions are Mixamo cycles stretched to 0.57 s.
- Kimodo throws nobody through the air. Only `die_blast` leaves the ground; a blast from behind or from the side knocks the body down. Its crouching takes all fall forward, so `die_crouch_back` is the end of a standing fall, cut from the squat on.
- Starts and stops are shaped in code, with no start, stop or pivot clips. There is no ragdoll and no foot placement on stairs. Dropped guns ignore walls, and a shortened fall slides the feet.
- Fingers hold one fixed grip per gun. Reloads do not move the magazine. The pistol has no clips of its own and reuses the rifle reload.
- The warden's legs differ in proportion from the reference skeleton, so its feet drift 2 to 4 cm per stance.
- The marksman is under 15k triangles.
- The Warden's plates hang on one bone each, so the elbow plate cuts into the sleeve when the arm is bent hard.
- The guns keep their 6,000 triangles in the bullet camera and show corners at the front sight.
- In full shade the front of a custodian's coat stays dark. Eyes, dial and the lighter legs carry him there.
