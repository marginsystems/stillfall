# Render

`createStage` in `src/view/render/index.ts` owns the WebGLRenderer, the scene, the main camera and every post pass. All tuning constants live in `tune.ts`, `film.ts` (`FILM`, `RANGE`, `CHROMA`), `calibrate.ts` (`GAINS`, `STEEL`) and `air.ts` (`AIR_MIX`).

## Frame order

1. `world.prepare` with `autoClear` on and the canvas bound. It works out where everything in the scene is, once for all passes.
2. Opaque pass into one RGBA16F target with 4x MSAA and a 24 bit depth texture. Layers 0 and `UNMIRRORED_LAYER`. The shadow map is rendered here and only here.
3. Steadying: details finer than a pixel are blended with the previous picture, see Shimmer. Only what changes is drawn back into the multisampled target.
4. Half resolution pass: GTAO and ray marched sun shafts, packed as (occlusion, outdoor light, indoor light, depth). Then a separable bilateral blur and a temporal resolve with reprojection.
5. The atmosphere is blended into the same multisampled target as `light + scene * transmittance`. Because it is blended in place, multisampled edges survive.
6. Deferred transparent objects, drawn with the same camera into the same target. The atmosphere quad is the first item of this render call, which saves one resolve.
7. Depth of field, only while `look.blur > 0`, blended into the same target.
8. Depth is cleared and `ARMS_LAYER` is drawn with `arms.camera`. The resolved world depth is kept (`resolveDepthBuffer = false`).
9. Exposure meter and adaptation, then the bloom chain.
10. One final pass to the canvas: lens effects, sharpening, bloom, exposure, colour balance, contrast, overlays, filmic curve, split toning, grain, dither.

Fog, occlusion, shafts and depth of field are all finished before the arms are drawn, so no mask is needed and arms materials of any kind stay clean.

## Transparent effects

`split.ts` filters the render list three.js builds for the main scene (`renderer.renderLists.get(scene, 0).finish`). Nothing in the scene graph is hidden or moved, so shadow casters, sorting, `onBeforeRender` hooks and multi material meshes behave as usual. The second call reuses the same camera object, which matters to effects that grab the frame in `onBeforeRender`. Shadow updates, the background and matrix updates are held off during that call. If nothing was deferred the second call is skipped.

Objects with `userData.ghost === true` are dropped from the main camera's lists in every mode, also when `on.split` is false or no world is attached. They stay in the scene graph, so they still cast shadows and still show in reflections. Transmissive materials are not filtered.

Drawn after the atmosphere:

- Additive, subtractive and custom blended materials, also when `transparent` is false but `depthWrite` is false and `depthTest` is true.
- Transparent sprites, points, lines and anything only on `UNMIRRORED_LAYER`.
- Normal blended transparent meshes that do not write depth or have opacity below 0.98.

Kept before the atmosphere, so they receive fog and occlusion:

- Decals: any material with `polygonOffset`, multiply blending, or custom blending that modulates the destination.
- Large or distant normal blended scenery (bounding radius over 120 m or more than 160 m away).
- Transmissive materials, because three.js needs the opaque list for its transmission pass.
- Opaque-looking transparent meshes that write depth.

Deferred objects get no fog of their own. Inside the playable area fog is under 10 percent, so this is hard to see. A distant additive beam stays at full strength.

## Atmosphere

- Calibration happens in `attach`. The exposure anchor and all scattering colours are derived from `world.sun` intensity, `world.ambient` at outdoor spots and a one time capture of `scene.background` into a 32 x 4 table of horizon colour. The look therefore follows whatever light scale the world uses.
- Fog has two exponential height layers (scale heights 260 m and 18 m), a soft start and a soft ceiling. Opacity along the ground: 2% at 50 m, 6% at 100 m, 14% at 200 m, 37% at 500 m, 61% at 1 km, 70% at 1.5 km. The game applies 38% of that depth (`AIR_MIX.fog`), which leaves the ridge in front of the broken clock about two thirds of its contrast. It was 70% and made every distance milky.
- Fog takes the colour of the sky behind it: 92% the captured horizon in that direction at 30% of its level (`HAZE_LEVEL`), 8% steel blue (`STEEL`). The mix is made for every pixel in `air-glsl.ts`. The colour `sky` of `calibrate.ts` only sets the steel blue and stands in where no horizon was captured. A fixed steel blue put pale blue hills in front of a warm sky. Sun inscattering uses two Henyey-Greenstein lobes tinted by a paled `world.sunColor`. On sky pixels only a thin band at the horizon is applied.
- Outdoor shafts march 28 steps up to 80 m through `world.sun.shadow.map`. Density is raised where a 64 x 64 summary of the shadow map shows nearby tall occluders, so beams between buildings read while open ground stays clear.
- Indoor dust marches 24 steps inside the nearest `level.rooms` (up to 6 candidates, 4 per ray, 40 m). Streaks are fixed in world space along the sun direction. Without rooms, `world.shelter` drives a fallback.
- Jitter is a generated blue noise tile advanced per frame, resolved over time. History resets on cuts and resizes.
- With no shadow map, shadows disabled or `shadow.intensity` 0, shafts are off and fog is unshadowed.

## Exposure and finish

- A 64 x 64 centre weighted log luminance meter is reduced through its mip chain. It also measures the spread of the frame in stops. Adaptation uses `frame.real`: about 90% in 1 s toward the dark and 0.7 s toward the light. The first 4 frames after `attach` snap.
- Compensation is 45% of the difference, limited to -1.0 and +1.5 stops. The storm is darker than the old evening, and with 60% the meter lifted it back to a washed out grey. Beyond 5 stops the excess is fully compensated so an unexpected light scale cannot leave the game black or white. `look.exposure` multiplies.
- Bloom: 6 levels, 13 tap downsample, Karis average and a soft clamp on the first level. A tenth of the light below the threshold bleeds and highlights above 1.2 carry most of it. Mixed in at 4%.
- Sharpening is light, skips flat areas and hard edges, and pulls down isolated bright pixels. Grain is barely visible. Triangular dither ends the pass.
- Depth of field: half resolution gather with 40 taps, separate near and far layers and tile dilation so foreground blur spreads over its silhouette. Largest radius is 1.6% of the image height. Suggested values: 0.2 to 0.3 while aiming, 0.7 to 1 for the bullet camera.

## Grade

The look leans toward the cover of the first version while keeping natural colour: steel blue shadows, deep blacks, firmer contrast and warm sunlight. Before this the whole frame carried the orange of the sun (1, 0.66, 0.38) and of the red steppe, AgX plus a compression above 0.9 held highlights near 220, and views with the sun behind the camera had a spread of only 1.1 to 1.5 stops against 1.8 toward the sun. A first pass that left earth tones 18% of their saturation and picked out fire with a narrow mask looked close to monochrome and cut hard edged patches into firelit walls.

1. A gentle cool white balance. Earth tones keep 47% of their saturation, 70% in sunlight, and other colours 75%. `CHROMA.makeup` scales warm colours by 1.3 because the new curve is less saturated than the old punchy AgX.
2. Strongly saturated warm colours such as fire, tracers and red paint fade out of the grade over a wide range (blue/red 0.05 to 0.3, green/red 0.35 to 0.6) and are tone mapped with the earlier AgX path, which keeps fire smooth.
3. Contrast follows the metered spread. Frames narrower than 1.75 stops are stretched around their mean, up to 1.45 times and by at most 0.8 stops down and 1 stop up. Views toward the sun are already wide and stay untouched. The stretch adapts at the pace of the exposure.
4. A filmic S curve `top * z / (z + k)` with `z = (x / 0.18) ^ 1.5`, middle grey at 0.125 and a ceiling of 0.88. Below middle grey the slope eases by up to 20% over 8 stops (`toe`, `toeStops`), so bodies in the shade keep their shape while black stays black. Half of it runs per channel and half on luminance, which keeps hues steady and lets highlights roll off toward white.
5. Split toning by display brightness: teal blue shadows, nearly neutral midtones with a slight cool lean, warm highlights.
6. Scenery beyond 120 m, fully from 600 m, loses 18% more colour and takes a trace of a cool tint. The atmosphere pass stores its transmittance in the alpha of the HDR target, capped at 0.99 beyond 120 m. Opaque arms overwrite it with 1, so they are left alone.
7. Indoors (`world.shelter`, eased) earth tones keep 80% and other colours 90%, the white balance is off, toning drops to a fifth, exposure rises 10% and the stretch stops at 1.25.

Measured on 960 x 540 frames without the overlay. Tints are mean RGB divided by luminance for the darkest quarter, the middle half and the brightest quarter. Chroma is max minus min channel. In colour balance the base look sits between halfway and two thirds of the way from the original to the first pass.

| Frame                         | Mean RGB        | Saturation | Chroma | Luminance p5 / 25 / 50 / 75 / 95 | Shadows            | Midtones           | Highlights         |
| ----------------------------- | --------------- | ---------- | ------ | -------------------------------- | ------------------ | ------------------ | ------------------ |
| Cover                         | 109 / 111 / 108 | 0.27       | 0.106  | 18 / 56 / 101 / 167 / 212        | 0.75 / 1.05 / 1.24 | 0.98 / 1.01 / 0.97 | 1.02 / 1.00 / 0.94 |
| open 0.5 before               | 133 / 117 / 102 | 0.31       | 0.132  | 23 / 59 / 111 / 192 / 215        | 1.29 / 0.94 / 0.70 | 1.15 / 0.97 / 0.81 | 1.04 / 0.99 / 0.92 |
| open 0.5 after                | 116 / 116 / 113 | 0.20       | 0.076  | 21 / 51 / 102 / 194 / 221        | 0.80 / 1.04 / 1.20 | 0.99 / 1.00 / 0.99 | 1.04 / 0.99 / 0.92 |
| weave 0.5 before              | 132 / 107 / 90  | 0.49       | 0.261  | 40 / 75 / 110 / 152 / 178        | 1.47 / 0.91 / 0.54 | 1.19 / 0.96 / 0.82 | 1.09 / 0.98 / 0.88 |
| weave 0.5 after               | 107 / 105 / 104 | 0.21       | 0.101  | 21 / 53 / 95 / 161 / 203         | 0.92 / 1.02 / 1.06 | 1.00 / 1.00 / 1.02 | 1.05 / 0.99 / 0.94 |
| blast 1.68 (base look) before | 147 / 117 / 91  | 0.44       | 0.228  | 24 / 69 / 117 / 180 / 210        | 1.55 / 0.89 / 0.48 | 1.28 / 0.95 / 0.68 | 1.07 / 0.99 / 0.88 |
| blast 1.68 (base look) after  | 128 / 116 / 103 | 0.25       | 0.133  | 17 / 59 / 110 / 183 / 220        | 0.95 / 1.01 / 1.03 | 1.13 / 0.98 / 0.83 | 1.07 / 0.99 / 0.88 |
| blast 1.68 (stopped) before   | 118 / 114 / 105 | 0.23       | 0.106  | 20 / 62 / 107 / 172 / 207        | 0.97 / 1.01 / 1.01 | 1.05 / 1.00 / 0.90 | 1.04 / 1.00 / 0.92 |
| blast 1.68 (stopped) after    | 116 / 113 / 105 | 0.24       | 0.113  | 19 / 61 / 105 / 173 / 207        | 0.96 / 1.01 / 1.02 | 1.03 / 1.00 / 0.92 | 1.04 / 1.00 / 0.92 |
| close 2 (stopped) before      | 106 / 114 / 115 | 0.24       | 0.075  | 10 / 42 / 107 / 188 / 205        | 0.72 / 1.05 / 1.28 | 0.91 / 1.02 / 1.05 | 1.00 / 1.00 / 0.97 |
| close 2 (stopped) after       | 104 / 113 / 117 | 0.28       | 0.089  | 9 / 40 / 106 / 189 / 206         | 0.69 / 1.06 / 1.34 | 0.89 / 1.02 / 1.09 | 1.00 / 1.00 / 0.97 |
| inside 0.5 before             | 103 / 91 / 77   | 0.28       | 0.110  | 40 / 73 / 93 / 112 / 144         | 1.17 / 0.97 / 0.76 | 1.11 / 0.98 / 0.84 | 1.09 / 0.99 / 0.85 |
| inside 0.5 after              | 95 / 89 / 79    | 0.19       | 0.070  | 31 / 64 / 88 / 113 / 157         | 1.06 / 0.99 / 0.86 | 1.06 / 0.99 / 0.88 | 1.06 / 0.99 / 0.89 |

## Look controls

`slow` crossfades to the earlier stopped time look, which the owner liked: it cools and desaturates the periphery, keeps cyan and hot orange, lifts the shadows slightly, uses AgX with a punchy look, and adds a trace of edge separation. `hurt` drains the edges and lays dark red over them after toning. `flash` adds warm light after the colour steps. `scope` opens a circular lens with a mil-dot reticle, rim distortion, dispersion and an eye box shadow that lags behind turning. `starry` changes the reticle to the star chart of the Observatory: a dial of 60 marks, twelve hours around an open centre, rungs for the drop and a red point. `cinema` adds 2.39:1 bars and a stronger grade. `shake` offsets and smears the image. `fade` goes to black. Invalid values are clamped.

### The front

The switch between normal and stopped time is one front that runs out from the middle of the picture, both ways. `pulse.ts` moves it with a spring (stiffness 11, damping 4, a kick of 0.9), and it passes the corners after about half a second.

- The old look lies outside the front and the new one inside, over a soft edge of 0.3 of the picture's half diagonal. So nothing swaps in one frame.
- The crest lifts the light 2.5 times and turns it cold, a swell of 40% trails behind it, and the picture bends by up to 1.6% of its height in fading ripples.
- The new look inside follows `look.slow` live. The bullet camera asks for only a part of the look (0.35), and that part stays a part.
- A front starts only when `slow` moves faster than 0.6 per second, and one at a time. It follows game time passed, not drawn frames, so a still taken with `advance` shows the right moment.
- Its force fades to zero between the corner and the end of its way. Without that, the corners lost a tenth of their light in the last frame. `test/storm.test.ts` covers this.

## Warm up

`Stage.prime` starts to build shaders while the rest still loads: once as soon as the town is complete, and again after each of the other parts. Those parts start to load when the last file of the town is in, not when the town stands, so the line never rests. They must not start sooner: requests share the line evenly, and `scene.bin` (4.7 MB) would arrive with the last of them. Three picks a program by the number of lights, so the call puts as many stand-in point lights into the scene as the effects will bring (`LAMPS` in `fx/light.ts`) and takes them out again. Without them every lit material would be built twice. `renderer.info.programs.length` after the first frame tells: 98 with and without the early start. 42 of them begin with the town, before soldiers and weapons have arrived. This only helps while the rest is still on its way over the network. With all files at hand the shaders and the loading compete for the same processor, and the start takes as long as before.

Pictures need the same care. Three uploads a texture when something first draws with it. The weapons are first drawn on Deploy, which froze the game for 0.5 s and then for another 0.26 s while the graphics process worked through the uploads. `prime` and `settled` now collect every texture in the scene, hidden things and those injected by `onBeforeCompile` included, and send them in small portions: 14 ms at a time while other parts load, 40 ms at a time once everything is there. `Soldiers.textures` adds those of soldiers who have not appeared yet. Loading takes 0.5 s longer on an M4 Max, and the longest frame after Deploy went from 517 ms to 96 ms. The first switch to a weapon and the arrival of the warden no longer upload anything.

Once a picture is on the graphics card, `release` in `pictures.ts` lets its decoded copy go, unless a texture still waiting reads the same one. Without that, 194 decoded pictures (2.2 GB) stayed in the page for the whole match: 2.3 GB against 0.8 GB for the page process on an M2, and the browser as a whole went from over 6 GB, which a computer with 8 GB has to swap out, to 4.9 GB. The price: after a lost context no picture can be sent again. The town's texture arrays never kept a copy, so a restored game already had a black town around intact weapons and soldiers. `main.ts` therefore reloads the page when the browser gives the context back, which leads to a working title screen.

On the first frame after `attach`, every material in the scene, hidden ones included, is compiled with the HDR target bound, and the depth of field passes run once. Soldiers spawned later are compiled as soon as they appear, even off screen. Each compiled program is pinned (up to 400), so removing the lobby's soldiers does not discard shaders that deploying needs again. See `warm.ts`.

The title shows riflemen and marksmen only, so that was not enough for the Warden. His coat, plates, tanks and visor have programs of their own, and the frame he arrived in had to wait for them. `src/game/standin.ts` therefore puts him into the frames behind the loading clock, at 5, 16 and 45 m, one for each level of detail. His programs are asked for together with all others, and one hidden frame draws him before the title shows. `node tools/arrival.ts` times single frames around his arrival and counts what reaches the graphics card since the frame before:

| In the frame                                      | Before                              | Now     |
| ------------------------------------------------- | ----------------------------------- | ------- |
| he arrives in                                     | 4 programs, 28 buffers with 0.91 MB | nothing |
| he first comes near enough for the finer geometry | 16 buffers with 3.74 MB             | nothing |

A soldier of a new kind needs an entry in `ABSENT` as well. `test/standin.test.ts` fails when a match brings one that neither the title nor the stand-ins have shown.

## Graphics settings

`src/game/graphics.ts` holds the settings of a player, their saved form and one table, `graphicsRows`, from which a menu draws everything. `drawingOf` turns them into a `Drawing`, and `Stage.adjust` applies that to the running match. Without a call the stage draws the full picture.

| Setting | High | Medium | Low |
| --- | --- | --- | --- |
| Anti-aliasing | 4 samples | 4 samples | 2 samples |
| Shadows | 4096 pixels over 80 m | 2048 | 1024 |
| Reflections | the whole picture | half its width and height | none, only the sky's light |
| Light and haze | occlusion, shafts and dust | the same | fog only |
| Steadying | on | on | off |
| Depth of field | on | on | off |

- A setting on Auto follows Quality. Quality on Auto is High and follows `ease` of `trim.ts`: the first step down in resolution takes Medium with it, and Low comes with the lowest resolution. If three steps do not help, both come back to full.
- The first picture with another number of samples would have every shader prepared again, in one piece. `ahead.ts` draws one thing for each material, hidden weapons and soldiers included, into a target of 16 pixels first, a few at a time, while the old target goes on. `adjust` resolves when the new target is in use, so a paused menu knows when to draw again. The graphics driver builds the shader of one big material in one piece, and that cannot be divided: on a first change, with a busy M4 Max, single frames took 250 to 430 ms, and 21 ms on every later one. So only the player changes the samples, in the menu. Auto keeps 4 in all its steps and never stops a match for them.
- The widest angle counts for the world only. The weapon keeps its own camera, and while aiming the world goes back to 60 degrees, so sights and scopes look and magnify the same for everybody.
- `applyGraphics` is the one call that hands all of it over, the field of view to the camera and the rest to the stage.
- Anti-aliasing switched off means no smoothing at all. Only a card that cannot smooth edges draws a larger picture instead, and that stays as it is.
- Steadying has no row of its own in the menu. It follows Quality and is off when anti-aliasing is off.
- Brightness is a power on the finished picture, so black stays black and white stays white.

## The way from the mouse to the picture

Turning is not smoothed: `mousemove` adds to the yaw, and the next frame draws with it. What can still make the mouse late is listed here.

- Pictures that wait for the card. `src/view/render/backlog.ts` marks the end of each frame on the card. While two pictures are unfinished, the loop draws nothing and reads no input, so a picture always starts with the newest mouse position. Measured on an M4 Max at 2560 x 1440 with the card always busy and the rate not held back by the screen, in one scene with the limit switched on and off: 27 ms instead of 60 ms from the start of a frame to the finished picture, at 66 instead of 67 pictures a second. Without the limit up to 20 pictures were waiting. After a quarter of a second it draws anyway, and at once after a new window size, because that wipes the canvas.
- Movement that is thrown away. The browser adds up all movement since the last frame. A fast turn with a 1600 dpi mouse is over 500 counts a frame, and until 2027-01-03 anything above 500 was ignored and 400 was the most that counted. `src/game/swing.ts` now takes all of it when the browser gives raw movement. Without raw movement Chrome on Windows sometimes reports the jump of the hidden pointer as movement, so there the limit stays and grows with the length of the frame.
- A lower resolution does not help once the limit is there. On the same busy M4 Max 960 x 540 took 28 to 32 ms, 1423 x 800 and more 28 to 29 ms. So the helper for slow computers still starts at 45 pictures a second. With 55 it made the picture blurry for nothing.
- `node tools/lag.ts` prints the time from the start of a frame, when the mouse position is taken, to the finished picture.

## Shimmer

Four things made the town flicker while the camera moved, each with its own cure. `node tools/steady.ts` turns or walks a camera through 14 places in steps of a third of a pixel, counts the pixels that go back and forth and draws a map of them. Rain is left out.

- **Depth.** The glass of the far buildings lies 3 cm in front of the wall. With the near plane at 5 cm one step of the 24 bit depth buffer is about 2.8 cm at 153 m, so wall and glass took turns. The near plane is 8 cm in play and 1 cm while the bullet camera crosses a wall. More would show through a ceiling: at the top of a jump the eye is 12.5 cm below it, and with the widest angle of 100 degrees a near plane of 8 cm reaches up 12.4 cm. Glass and trims of the far buildings also carry a few depth steps of priority in the fourth number of `aInfo` (`LIFT` in `world/index.ts`).
- **Ground.** The height that shifts the stones of the ground was read four times finer than the picture can show, which left salt and pepper instead of stones. `rough` in `ground.ts` picks the level of detail.
- **Things thinner than a pixel.** Masts, bars, branches, wires and fences. `steady.ts` takes each pixel of the town back to where it was in the previous picture and keeps up to 88 percent of it. The past is held within the range of the nine pixels around it, it counts only where neighbours differ, from 2 m on and fully from 4 m. It is dropped after a cut, outside the picture and where the depth does not fit. Flat walls stay as drawn, so nothing gets softer.
- **A choice with a tie.** The rain streaks of a wall run along x or z, whichever its normal faces less. On walls turned by exactly 45 degrees, such as the legs of the clock tower, both are the same number, and rounding picked another one in every picture. The whole face jumped between two patterns. `surfaces.ts` now needs a clear difference, and a tie always falls the same way.
- Moving things are never blended. Their materials write a negative alpha while the opaque pass runs (`toggle('moving')`), and the pass leaves them and their neighbours out.

## Slow computers

A frame costs about 4 ms plus 3 ms per million pixels on an M4 Max. A chip with a seventh of that power would show 11 frames a second at the 2560 x 1440 a Retina laptop gets. `src/game/trim.ts` finds a resolution that runs, already behind the title screen.

- It looks at the time between frames in windows of 0.9 s, without those longer than three times the median. A computer that holds 45 frames a second keeps the full resolution, stutters included.
- Below that the share of the resolution drops by up to 40% at a time, down to 960 x 540 pixels. The quality goes down with it, see Graphics settings.
- If three steps did not make the frames clearly faster, the pixels are not the reason, for example when a battery saver caps the display at 30 Hz. Then the full resolution comes back and stays.
- Safari draws a frame from another origin at about 23 pictures a second until the player clicks or presses a key in it. `reined` keeps the helper still until then. Otherwise the title turns blurry and sharp again, and both searches are used up before the match.
- After 12 smooth seconds it tries a higher share, so a short slow spell is undone. Two failed tries end that.
- Only the render target changes, before the frame is drawn. The HUD keeps its full resolution, and the render scale from the settings applies on top.
- `debug` and `film` keep a fixed resolution.

## Cost

Measured on an NVIDIA L4 (ANGLE D3D11) at 1920 x 1080 with GPU timer queries, in the real world:

| Pass                                  | ms           |
| ------------------------------------- | ------------ |
| Occlusion, shafts, blur, temporal     | 0.44 to 0.51 |
| Atmosphere composite and transparents | 0.33         |
| Exposure and bloom                    | 0.14         |
| Final grade                           | 0.20         |
| Depth of field when active            | 0.6          |

That is about 1.1 ms per frame, 1.7 ms with depth of field. The whole frame with the world took about 5 ms. Above 1350 pixels of height the low resolution passes use a larger divisor so their cost stays flat.

## Lab

`node tools/bench.ts render [filter] [WxH] [query]`. Query options: `&meter` reports metered stops per shot, `&cost` times each pass, `&settle=N`, `&no-shafts` (also `fog`, `occlusion`, `bloom`, `split`), `&world` loads `src/view/world` when present. `inspect(stage)` exposes the same switches.

## Traps

- A shader is prepared once for every kind of target it draws into: format, number of samples, depth. Drawing the town into a cube of 256 pixels for the reflections in shards and casings (`fx/town.ts`) had all its 28 shaders prepared a second time, 1.5 s on a first visit, right after the title appeared. It is drawn into a target of the same kind as the main one now and copied to the cube.
- Never draw with a shader that is not built yet. The page then waits for it and for every shader asked for before it, and the graphics process waits as well, so even the loading picture stands still. The kill badge is made while the files are still on their way, asks for its shaders and draws only once they are there (`mintBadge`, `render/ready.ts`). Before, it cost 1.7 s in one piece.
- The smoke pictures (`loadBooks`) are drawn once while the town loads. They ask for their shader and wait for it as the badge does. Drawing at once held the page for 1.4 s.
- The title waits until the card has drawn everything asked of it (`drawn`), and the canvas stays hidden until then. A visible canvas is part of every picture the browser shows, so the loading picture waits for its first frame as well. The stop after the button went from 1.1 and 1.6 s to 0.5 s, the button comes 0.4 s later.
- A long `texSubImage2D` in a profile of the start is not the copying. On an idle card a picture of 2048 pixels takes 5 ms. The call waits while the graphics process prepares shaders, so cutting large pictures into strips only moves the wait into the first strip. Tried and dropped.
- On a slow processor the page itself is what a start waits for: 20.6 of 22.9 s with a processor slowed down four times. Loops over every corner of a body, an emblem or the town run hundreds of thousands of times there. Keep arrays, spreads and `map` out of them, and use `Math.sqrt` instead of `Math.hypot`, which takes four times as long. Done in `relief.ts`, `hug.ts`, `refine.ts`, `solids.ts`, `clock-forge.ts` and `spans.ts`: the page is busy for 16.7 s now. The soldiers and the town are the same to the last bit, the emblems to 14 decimal places.
- Measure in the Chrome players have. The Chrome for Testing that automation tools bring along (156) showed 1.2 s of standstill in the loading clock, the installed Chrome (159) 4.8 s, with the same build and the same settings. All numbers above this line come from the first one.
- The browser paints words and 2D canvases on the graphics card as well, and that work waits behind our shaders. A tip that changed while shaders were built stopped the loading clock for up to 1.5 s, the map of the HUD for 0.6 s. So all words of the loading screen are on the page from the start, each on a layer of its own with an opacity of 0.002, and only fade (`ui/words.ts`). At 0 the browser would put off painting them. Canvases that are painted once and then copied ask for `willReadFrequently`, which keeps them on the processor. The HUD is not drawn while the start rehearses. Over five runs each, all stops together went from 5.0 to 3.3 s on average, the longest from 0.94 to 0.68 s.
- The first full picture sends all geometry and prepares most shaders for drawing, 3 s of work that the page used to ask for in one piece. `inGroups` shows 12 things at a time and asks for one small picture each, with up to three under way so that the card never waits. In the installed Chrome the longest stop of the loading clock went from 0.9 and 1.2 s to 0.5 and 0.6 s, all stops together from 4.8 to 4.2 s, and the button comes as soon as before.
- Tried and dropped, all measured by turns on a first visit: sending the geometry in portions of its own, drawing each thing as soon as its shader is ready and waiting for the card after every few, and building the weapons only after the button. `inGroups` differs in that it starts when all shaders are built and never waits for the group it has just sent. Together 11.5 s to the button against 10.8 without them, in three of three runs. The compiler of the driver is the limit, and every extra step takes time from it. In the installed Chrome: sending pictures only when no shader is being built (0.5 s later, as many stops).
- A `flat` varying must have the same value at all three corners of a triangle. WebGL reads it from the last corner, Metal and Direct3D from the first. To give WebGL's answer, the browser writes a new index buffer for every draw on a Mac, about 300 MB more in the graphics process, and sends every triangle through a geometry shader on Windows. `takeFirstCorner` picks the first corner instead, which saves both. `aInfo` is the only flat value that differs between vertices of one draw, and `test/world-level.test.ts` checks it for every triangle of `scene.bin`. The clocks pass theirs per instance (`aHands`, `aSpot`) and the hills one value for the whole draw (`vScope`).
- The in place composite samples the resolved depth texture while drawing into the multisampled framebuffer of the same target. This was verified on llvmpipe and D3D11. Without separate multisample buffers a copy of the depth is used.
- A mesh pushed straight into a render list is not drawn unless three.js prepared its geometry, so the composite quad joins `scene.children` for the duration of the call.
- `resize` sets the pixel ratio and leaves the canvas CSS size alone.
- The canvas does not preserve its drawing buffer. Read pixels in the same task as `draw`.

## Known gaps

- Occlusion and fog share one scalar transmittance, so fog extinction is not coloured.
- Shafts end at the edge of the sun shadow frustum.
- Transparent effects are blurred by the depth behind them.
- The cost table above predates the current grade.
- The table of colour measurements above was taken before the storm sky and the new curve.
- While the front runs both grades run, which costs one extra tone mapping per pixel for about half a second.
- Not measured on Apple hardware. The fallback without 4x MSAA is untested.
