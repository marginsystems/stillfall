# World

Meridian, a 1970s research town on a red steppe. The playable square is 140 x 140 m with flat ground at y = 0. The main street runs along z. Team 0 spawns at +z, team 1 at -z, both behind blast walls. The breached core stands 1.1 km away toward -z.

## Rebuild

Run on a Linux machine with 8 cores.

```sh
bash tools/world/assets.sh                 # download and process Poly Haven sky, surfaces and props
bash tools/world/make.sh --draft           # quick bake, about a minute
bash tools/world/make.sh --budget 400 --samples 128
node tools/world/early.ts                  # level.json and placement checks only
node tools/world/credits.ts                # docs/credits-world.md
python3 tools/halves.py <names>            # the small copies, after any change to a picture in surfaces/ or props/
bash tools/world/shoot.sh opening+lab 960x540
node tools/world/tour.ts shots/tour 'inside=0.4,dorm,admin'   # after npm run build, through the real game
```

`REPAINT=1` repaints decals and foliage. Downloads are cached in `/tmp/stillfall-cache`. `tools/world/thin.ts` loads meshoptimizer 1.1.1 from `/tmp/mo`, so it is not a project dependency.

## Generators (`tools/world`)

| File | Role |
| --- | --- |
| `mesh.ts`, `looks.ts` | Mesh builder with transforms, lightmap charts and the material palette |
| `walls.ts`, `building.ts` | Walls with openings, reveals, sills, lintels, frames, doors, plinths, skirting; storeys, slabs, roofs, parapets |
| `parts.ts` | Stairs, railings, lamps, awnings, drainpipes, cables, pipes, vents, lattice masts |
| `facade.ts` | Eaves, cornices, pilasters, bands, deep window surrounds, sunshades, entrance canopies, balconies and rooftop structures, one style per building |
| `lookout.ts` | The few props of the way up the administration building and on top of its stair tower |
| `lighting.ts` | Per-room lamp balance and colour, extra lamps over tables, wall lamps, daylight openings |
| `furniture.ts`, `dress.ts` | Code-built furniture and the per-room dressing recipes |
| `cover.ts`, `nature.ts` | Sandbags, barriers, walls, crates, truck, rubble, poles, fences, dead trees, shrubs, rocks |
| `town.ts`, `grounds.ts`, `beyond.ts` | The eight buildings, the outdoor layout, distant scenery and the core |
| `nav.ts`, `checks.ts` | Walkability flood fill and placement checks |
| `build.ts`, `pack.ts` | Atlas packing and binary output |

Each placed object is recorded in `public/world/manifest.json` with its family, support and collider. The checks fail on floating objects, objects in doorways, unreachable or blocked spawns, spots and rooms, colliders away from their shape, buildings with fewer than two entrances, and spawns of opposing teams that see each other. Spots that end up inside geometry are moved to the nearest free cell.

## Facades

`facade.ts` and `lighting.ts` run after the town and the grounds are composed and never draw from `site.dice`, so furniture, colliders, panes and staged takes stay exactly as they were. Piers and thin bands stop rounds and no people, sills add no colliders. Everything a person could stand on does both, see Ledges. Deep projections sit above head height or on the upper storey, and faces with outside stairs or the walkable balcony are left clear. Large pieces are lightmapped and cast sun shadows from both sides.

The sun stands 18 degrees up, so a horizontal eave of depth d throws a vertical wall shadow of about d × tan 18°, roughly a third of its depth (0.32 d). Vertical fins, window boxes and pilasters carry most of the cast shadow on the sunlit north and west faces; eaves and canopies read mainly through baked sky occlusion.

The canteen's main sign hangs on the tall wall under the high side of its shed roof, above the entrance awning.

## Ledges

Canopies, awnings, window hoods, eaves, deep bands, upper balconies, pitched roofs and rooftop structures hold a person and stop rounds.

- `Site.ledge` takes one box, `Site.slope` a row of steps at most 0.08 m high, which is how a yaw-only box follows a pitched surface. Both only queue. `Site.settle` writes them after the facades and the lighting, so no pier, band or lamp moves because of them. `site.ledges` is the index of the first one, and `build.ts` keeps them out of the bake.
- Upper balcony rails and the pergola over the street balcony stop people but not rounds (`only: 'move'`). Each pergola slat stops rounds by itself.
- Piers and bands less than 0.3 m deep stop rounds but not people (`only: 'shoot'`): as walls they would catch everybody who slides along the building.
- A standing jump rises 1.0 m, and the feet may land on anything up to `STEP_UP` above them, so a ledge can be reached from 1.42 m below. At a walk a level jump carries about 3 m, at a sprint about 5 m.
- A jump under a low canopy ends with the head at its underside (`walk` in `body.ts`). Without that the head went into the box for one step, and `push` threw the player out sideways.
- Bots do not use these places. `locate` finds no node within 1.2 m of height, so a hunt for somebody up there ends at once and the bot goes on with its round. It still sees and shoots them.

`test/climb.test.ts` tries all of it, including the way up to the stair tower with ordinary keys.

## Files (`public/world`)

- `level.json`: the `Level`.
- `scene.json`, `scene.bin`: merged static geometry (zlib deflate). Positions and UVs are float32, normals int8, tint and info uint8, lightmap UVs uint16. A build packs them smaller, see below.
- `props.json`, `props.bin`, `props/`: prop library with uint16 positions, merged per building at load. Textures are 1024 px for large props and 512 px for small ones.
- `surfaces.json`, `surfaces/`: `_c.webp` colour and `_d.jpg` (normal x, normal y, roughness). 2048 px for hero surfaces, 1024 px otherwise.
- `surfaces/half/`, `props/half/`: every one of those pictures at half its width and height, written by `tools/halves.py`, and `half/` with the same of the decals, the leaves and the dial of the tower clock. The data pictures (`_d`, `_m`) are there twice, as `.avif` and as `.jpg`. A browser loads 8.9 MB of it, or 11.9 MB when it cannot read AVIF, next to 50 MB.
- `ground.bin`: 1024 x 1024 mask over 160 m (road, paving, puddle, track).
- `light.webp`, `groundlight.webp`, `probes.bin`, `light.json`: baked light.
- `sky.webp` (8192 x 2048), `sky.hdr`, `sky.json`, `decals.webp`, `leaves.webp`.
- `dial_c.webp`, `dial_d.jpg`: the one clock dial, 1024 px (colour and lamp glow, normal and roughness).
- `litter.webp`: eight leaves, four sheets of paper, the letters of the split flap board and its header, 1024 px.

## Small pictures first

The pictures of walls, ground, props, weapons, tools and soldiers are 76 MB, far more than all other files the title waits for. A start therefore loads copies of half their width and height, and the full pictures follow once the Deploy button is there. Nobody should see the change, and the end is the same picture to the bit.

- `exchange.ts` owns the change for everything that is drawn. `replace` takes the pages of a texture and where to put the full one. It loads two files at a time and at low priority and fills a second texture with them in tiles of 512 x 512. `step` runs in the `prepare` of the town and sends at most two tiles a frame, one while frames come later than 50 a second.
- Data pictures come as AVIF (`load.ts`). It is the only format here that keeps the three channels at full size and is smaller than JPEG: 4.1 MB instead of 7.2 MB. `tools/halves.py` picks for each the smallest file that is in no channel further from the exact half than the JPEG, or than one percent, measured as the root of the mean square. The colour pictures stay WebP, because AVIF saved nothing there at the same error. The loader first lets the browser read a picture of 312 bytes. Where that fails, or an `.avif` does not arrive, the `.jpg` is loaded.
- `slabs.ts` keeps the layered textures of the town: `lay` returns a uniform with the small picture, `refine` asks for the full one.
- `closestFirst` in `src/game/closest.ts` sets the order of the full pictures: the rifle in the hand and the hands, decals and leaves, the ground, the other weapons, walls, props and hills, the soldiers, and the rest. They wait until the late parts are in (`docs/render.md`, Late parts), 8 s at most.
- `models.ts` does the same for models, and for the single pictures of the town that `small` in `load.ts` brings. The files in `public/` hold their full pictures. A build puts the copies from `assets/half/` into the models and writes the full pictures to `full/`, each under the hash of its content (`tools/models.ts`). Textures that look alike share one full picture. The weapons and hands come first.
- The same build step packs the geometry of every model (`tools/squeeze.ts`, `EXT_meshopt_compression`, which the loader in `models.ts` unpacks). Faces stay the same. Points keep 17 bits and move by less than 0.04 mm, normals keep 12 bits and turn by less than 0.03 degrees. That takes 6.7 MB off the package. The files in `public/` are never touched.
- A small picture stands in for the second detail level of the full one (a mean over two by two pixels, colour in linear light) and differs from it only by its compression. The full texture takes its place when all tiles and levels are on the card, held to that second level by `TEXTURE_MIN_LOD`. The limit then falls from 1 to 0 over 1.2 s (`levels.ts`).
- A shader that reads a fixed detail level has to take it from `textureSize`, or it would read a blurrier level from the small picture. The one exception is the level of 2 x 2 pixels read in its middle: that is the mean of the whole picture, as is the last level.
- If a full picture does not arrive, the small copy stays, the pictures already under way for the same texture finish, and only then is that texture given back. The console says so.
- Benches, staged takes and anything with `debug` or `film` in the address wait for the full pictures. `?quick` makes a bench start like the game.
- After a change to a model with pictures, `python3 tools/halves.py` writes the missing copies and names those no model uses any more. The build stops when a copy is missing.

`node tools/sharpen.ts world:street,arms:sniper-hip 1920x1080` proves it with a still camera: names of benches in `lab/` and of their shots. It compares each frame with the one before, from the last one with small pictures to the end of the exchange. The last frame of every view was the same as in a start with full pictures, to the bit. On the way there:

| Pixels changed by more than 8 of 255 | from one frame to the next, at most | between the first and the last frame |
| --- | --- | --- |
| street, 1920 x 1080 | 0.09% | 0.15% |
| plaza, 1920 x 1080 | 0.02% | 0.04% |
| office, 1920 x 1080 | 0.05% | 0.86% |
| sniper, 1280 x 720 | 0.17% | 0.71% |
| carbine, 1280 x 720 | 0.05% | 0.31% |
| pistol, 1280 x 720 | 0.31% | 0.87% |
| saw launcher, 1280 x 720 | 0.03% | 0.16% |

The first and the last frame of each view, the worst one with the one before it and their difference (eight times enlarged) are in `shots/sharpen/`. What is left in it comes from the compression of the small copies.

The geometry of the town is the largest single file. Deflate finds little in rows of floating-point numbers, so a build writes the large files of the town anew (`tools/lanes.ts`), and `lanes.ts` puts them back while the town loads. A file without the mark at its start is taken as it is, so `npm run dev` and the tests read the ones in `public/`.

| File | in `public/` | in a build | what changes |
| --- | --- | --- | --- |
| `scene.bin` | 8.50 MB | 3.05 MB | places and texture coordinates are kept to 1/65536 (of a metre, of a repeat) |
| `props.bin` | 1.71 MB | 1.16 MB | nothing, but the order of points and triangles |
| `probes.bin` | 0.91 MB | 0.76 MB | nothing |
| `sky.hdr` | 0.88 MB | 0.39 MB | nothing |
| `ground.bin` | 0.31 MB | 0.17 MB | nothing |
| `soldiers/motion.bin` | 0.45 MB | 0.29 MB | nothing |

- Numbers are stored as the difference to the same number of the point before, all first bytes, then all second bytes and so on. Until January the bytes themselves were sorted like that, which made 4.7 MB of `scene.bin`.
- A place moves by 0.008 mm at most. That is the step between two neighbouring floating-point numbers 64 m from the middle of the town, so the old file was no more exact at its edge. Points that met still meet, because each place is stored once and the others refer to it.
- Triangles of props are sorted for `meshoptimizer`, which the loader for models brings along. Glass keeps its order, since it is blended in that order.
- Motions are compared with the frame before. `soldiers/index.ts` takes the plain file as well.
- Probes and sky are pictures: each value is guessed from its neighbours to the left and above, and only the error is stored, for green and blue as the difference to the error of the colour before.

`node tools/weight.ts dist` loads the build in a browser that draws nothing and prints, by folder, what the Deploy button waits for, what is fetched beside the work on the first frame, and what comes after. Sizes are as the live host sends them: `.glb`, `.bin`, scripts and data with gzip, pictures as they are. It fails when the start waits for a file that `tools/check-build.ts` counts as later.

`npm run check` keeps the first number under `start` in `tools/build-budget.json`, without a browser: every file of the build counts unless the list `LATER` in `tools/check-build.ts` names it, or a small copy or an `.avif` next to it stands in for it. So a new file counts until somebody makes sure that the start does not wait for it.

| The button waits for | MB | files |
| --- | --- | --- |
| all soldiers and weapons, 2 January 2027 | 40.4 | 143 |
| late parts left out, see Late parts in `docs/render.md` | 34.9 | 129 |
| geometry, light and motions packed anew | 31.8 | 129 |
| data pictures as AVIF, small copies of decals, leaves and dial | 27.7 | 129 |

`node tools/start.ts dist,other 50 100` measures a start over a line of 50 Mbit/s and 100 ms: when each part arrives, when shaders are asked for and ready, decoding, uploads and long pauses. `FRESH=1` gives every shader a new constant, so the driver starts without a cache like a first visitor's.

| | files before the title | a line of 50 Mbit/s needs | of 100 Mbit/s |
| --- | --- | --- | --- |
| full pictures | 73.0 MB | 11.7 s | 5.8 s |
| small pictures first | 41.5 MB | 6.6 s | 3.3 s |

That is the line alone. In a start at 50 Mbit/s and 100 ms the last file was there after 10.4 s instead of 16.8 s. The machine for this has no graphics card, so its title came after 51.4 s instead of 55.4 s, 40 s of both for the shaders. At 100 Mbit/s it is too busy with other work to take the files as they come, and its times jump about.

## Sky and sun

The sky is `cedar_bridge_sunset_1`, prepared by `tools/world/sky.py`: mirrored and turned so that the sun stands 18 degrees up and 38 degrees west of -z, with the skyline, the sun disc and the violet cast taken out. The light was baked with the sun and the sky of an earlier panorama, and `sky.json` still holds those values. Changing the direction, colour or strength of the sun means a new bake.

`sky.webp` covers -3 to 90 degrees of elevation in a logarithmic code (`light = 0.01 * 2 ^ (9 * code)`), because sRGB steps showed as patches in the dark cloud. `sky.hdr` has no sun disc and feeds `scene.environment`.

The sun is a `DirectionalLight` with a 4096 shadow map over 80 x 80 m, centred 24 m ahead of the camera and snapped to texels. It reaches about 64 m ahead across the sun and much further along it. `sun.shadow.bias` is -0.00012, a depth-only offset in the shadow map's depth units. `sun.shadow.normalBias` is 0.025 m (2.5 cm), pushing the lookup along the surface normal. The normal bias sets the shadow offset; an earlier 12.8 cm value detached the shadows of small overhangs. `sun.shadow.matrix` is the standard three.js one. `sun.shadow.map` is made in `sun-map.ts` so that its depth is a texture the graphics card can compare with by itself, at no extra memory. three.js softens the sun's edge with 16 single looks at the map and blends them. Their weights fall into pairs, so four blended looks give the same shade (`test/sun-map.test.ts`). In a fight at 1280 x 720 that took 2.7 ms of 28.7 from a picture on an M2. The air still reads the packed depth in the colour of the map. `toggle('shadows')` changes `shadow.intensity` so the map stays allocated.

## Bake

Cycles on CPU, 4 diffuse bounces, indirect clamp 1.5. Values are the radiance of a white diffuse surface; the shader multiplies by PI to get irradiance.

- One 4096 atlas: 36 texels/m on indoor floors and walls, 32 on ceilings, 14 on outdoor walls, 4 texels of padding per chart.
- Four passes: bounce light with sun, sky and lamps (half resolution), direct sky and window daylight (half resolution), direct lamp light (full resolution) and ambient occlusion over 1.4 m (full resolution).
- Every outer window and doorway gets a rectangular area light facing inward, cool on shaded sides and warm on sunlit sides. Its power is shared out per room by glazed area.
- Lamps: 120 W per unit of `power`, a downward spot of 100 to 105 degrees with a little omni spill. Ceiling lamps move over the nearest free-standing table.
- Each room is mixed on its own toward a target of 0.14: lamp pools peak near 3.6 times the target, daylight near 1.7 times, bounce sits at half of it. Occlusion darkens bounce and daylight fully and lamp light by half. A gentle curve then keeps the median near the target, rolls off highlights and holds a floor of 0.025.
- Outdoors, occlusion below 0.85 is deepened so eaves and recesses read. Open surfaces are untouched.
- Furniture, bedding, shelves, clutter, door leaves, boarded windows, pipes, ceiling beams and every indoor prop over 0.3 m occlude in the bake.
- Only fully enclosed texels are refilled from neighbours. Dark texels under furniture are kept. Bounce and daylight are denoised with OpenImageDenoise; lamp light and occlusion get a light blur.
- Ground: a separate 1024 map over 160 m with occlusion over 3 m.
- Encoding: `stored = (v / range) ^ (1 / 2.6)`. Load without colour conversion and with `flipY = false`.
- `light.json` carries the stamp of the geometry it was baked for and a coverage record per room.

Final bake: 42 samples for bounce, 20 for daylight, 12 for lamps, 12 for occlusion, 96 per indoor probe direction, 293 s on 8 cores, range 1.6. Median luminance: atlas 0.160 (95th percentile 0.698), ground 0.378, indoor probes 0.177 (90th percentile 0.362), outdoor probes 0.325. 13,328 valid indoor probes (2,549 grid points before) and 62,833 outdoor. The median ratio between the brightest and darkest side of an indoor probe is 4.9 (3.6 before). An upward probe in open sky measured (0.391, 0.391, 0.432) against the expected (0.395, 0.395, 0.435).

Coverage is the share of baked texels that are not enclosed by other geometry. Lamps include the glow of consoles and mainframes.

| Building | Rooms | Lamps | Openings | Probes (rejected) | Lightmap texels | Coverage | Bright to dark (p90/p10) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| guard post | 1 | 1 | 5 | 260 (28) | 0.15M | 92% | 16x |
| dormitory | 2 | 10 | 12 | 1,362 (198) | 0.78M | 95% | 15x to 16x |
| administration | 7 | 28 | 28 | 4,397 (267) | 2.27M | 92% | 10x to 16x |
| laboratory | 3 | 16 | 13 | 2,505 (145) | 1.07M | 91% | 9x to 14x |
| canteen | 2 | 10 | 11 | 1,185 (107) | 0.69M | 91% | 9x to 15x |
| workshop | 1 | 8 | 10 | 2,521 (125) | 0.79M | 93% | 14x |
| radio hut | 1 | 6 | 6 | 398 (42) | 0.23M | 90% | 13x |
| bunker | 2 | 7 | 7 | 700 (80) | 0.43M | 92% | 17x |

## Probes

Each probe stores the six hemispheres as they were baked, an ambient cube of six RGB values, so the full contrast between opposite sides survives. `probes.bin` holds six planes of RGB bytes over one shared volume.

- Outdoors: grid origin (-72, 0.6, -72), spacing (1.5, 1.15, 1.5), 97 x 7 x 97 probes, filled only from probes outside buildings.
- Indoors: every room has its own grid at about 0.75 m, inset 0.35 m from the walls and packed beside the outdoor grid. Probes inside colliders or furniture, or whose rays mostly hit back faces, are rejected and filled from the same room. The bake fails if a room has fewer than four valid probes. Furniture and props stay in the scene for this pass.
- Indoor cubes are reshaped halfway toward a key light along their dominant direction. At load `probes.ts` derives that direction and its strength. The shader blends in a wrapped Lambert key and adds a specular lobe from the same direction. Normal maps on lightmapped walls respond to it too.
- Code-built furniture and props darken near the floor and near walls.
- Static geometry knows its room per vertex; `light()` finds the room per fragment.

`light()` replaces indirect diffuse with probe irradiance and scales environment reflections by local brightness. Indoor light has a flat gain of 1.1 (`LOOK` in `src/view/world/index.ts`). `ambient()` returns the same value. Materials marked `userData.body`, which soldiers use, keep their extra fill outdoors. Indoors they get a proportional lift, a small top-down fill and a rim from the room's key light.

`test/world-level.test.ts` checks that every room has lamps, valid probes and lightmap coverage with real contrast.

## Rendering

All architecture shares one material per lighting mode through texture arrays, and props are merged per building. Interiors beyond 50 m are hidden, small and glass props beyond 22 m, and interiors beyond 15 m stop casting shadows. Distant rocks are split into eight sectors so that most are culled. The merged meshes are far larger than a view, so `in-view.ts` draws only their parts in view, in the main picture, the reflection and the shadow map alike. `spans.ts` cuts each index buffer, in its own order, into runs of 128 to 1,024 triangles with a box around each. Before a mesh is drawn, the boxes are held against the camera of that pass, sixteen at a time first, and the runs that reach into it go out in one `WEBGL_multi_draw` call, or one draw per run where the browser lacks it. The order of the triangles stays, so the picture is the same to the last bit. In the street 1.5 million triangles in the main picture become 0.3 million. Meshes whose corners move on the processor carry `userData.changes` and are left out, ground that sinks in its shader says how far in `userData.sink`, and every box is wider than leaves sway (`SWAY`). Distant terrain, scenery and the core use an unshadowed analytic light.

Puddles share one planar reflection at y = 0, full resolution, half float, 4x MSAA, with an oblique near plane. The pass is skipped when no puddle within 90 m is in view. Rain ripples follow `frame.time`. The ground, decals, foliage and everything floating above the core sit on `UNMIRRORED_LAYER`. Distant scenery gets its own distance haze inside the reflection (`wInMirror`), because the stage's fog does not reach that pass.

The puddle channel of the ground mask is blurred at load. Shores follow that field plus one slow wave and are antialiased with `fwidth`. Surface blends use a blurred mip of the albedo, never single texels. Asphalt has reduced relief and albedo contrast, a roughness floor that rises with distance and compressed direct specular, which removes sparkle.

The broken rings above the core are cut from the `far` and `glow` index buffers at load (`core.ts`). The broken reference clock stands there instead (`regulator-core.ts`).

What a surface does not need is not worked out. `lights.ts` changes the lamp code of three.js for every material of the town, the soldiers and the weapons: the four lamps of the effects are left out while none of them burns, which one sum over their colours tells for the whole picture, and the sun's shadow map is read only where a surface faces the sun. The ground and the walls skip noise whose weight is zero: puddle shores away from puddles, ripples on dry ground, lane marks beside the lane, rain streaks indoors. On an M2 that took 1.5 ms of 22.8 from a picture of the street at 1280 x 720 and 2.4 ms of 28.3 in a fight, with the same picture.

`prepare` must run before the main pass. If a render target is bound, the reflection takes its size.

Measured in the lab at 1280 x 720. "View" is the main pass alone; "frame" adds the shadow pass, the reflection pass and the lab's composite.

| Shot | View calls | View triangles | Frame calls | Frame triangles |
| --- | --- | --- | --- | --- |
| opening | 57 | 1.07M | 107 | 2.29M |
| street | 59 | 1.40M | 113 | 2.87M |
| street, reflection off | 59 | 1.40M | 83 | 2.07M |
| dorm | 42 | 1.14M | 87 | 2.43M |
| perch | 57 | 1.41M | 105 | 2.85M |

The facade pass adds about 11,000 triangles and no draw calls. In the game at 960 x 540, `inside` went from 145 to 146 calls and `open` from 225 to 226.

Before the culling was tightened, the worst of all 18 shots was 69 calls and 1.71M triangles in view, and 120 calls and 3.39M triangles per frame. Frame times on a GPU were not measured.

## Stopped clocks

Meridian kept the time for a whole country, and at 7:42 the reference clock broke. Every clock in town stands at 7:42. `clock-places.ts` is the only list of them: kind, position, direction and radius. Yaw 0 faces +z, which is what a camera looking up the street sees.

| File | Role |
| --- | --- |
| `clock-places.ts` | Where the 21 places with 38 dials are |
| `clock-drive.ts` | The movement of the second hands, no Three.js in it, tested in `test/clocks.test.ts` |
| `clock-forge.ts` | Mesh builder for lathes, tubes, boxes and grids with real bevels |
| `clock-cases.ts`, `clock-hands.ts` | Cases, column, brackets, rails, panels; dial, hands and glass |
| `clock-skin.ts` | Materials of dial, hands and glass |
| `clock.ts` | Puts it together: one merged mesh outdoors, one per room, three instanced meshes for all dials, hands and glasses |

- Normal time: a second hand is pulled toward the next mark by a spring with little damping, shivers there for 0.16 to 0.28 s, falls back and bounces once. Every clock draws its own waits and its own weak tries, so no two move together for long. It never passes the next mark.
- Stopped time: all second hands sweep together at 75 degrees per second, the minute and hour hands turn with them in the right ratio, and the lamp behind the enamel goes up by 55 percent. Both ease in over about half a second. When time returns, a damped spring takes the hands back to 7:42 in about 1.5 s.
- The drive runs in steps of at most 1/240 s that add up to the frame time, up to `LONGEST` (0.2 s). A longer frame counts as 0.2 s, and the game loop already cuts it at 0.1 s, so after a hitch or a tab in the background the hands go on from where they were and do not catch up. No clock falls out of step with another, because all of them share one turn. Rounding to whole steps made the clocks run a third too slow at 165 Hz and stand still above 480 Hz.
- The hands are real geometry 8 to 15 mm in front of the dial. Their shadow on the dial is computed from the sun's direction in the dial's own space, because the shadow map has 2 cm texels and would lose a 9 mm hand.
- Dials of rooms that are not drawn hide with their case (`show`), and indoor dials never appear in the puddle mirror. Without that, dials floated in front of closed walls.
- The old wall clock prop is skipped in `props.ts`. It showed ten past ten.

## Ground near the player

The street used one 2048 px asphalt scan and one soil scan, 3 m per tile. At eye height that is a soft noise. Within 17 m three more scans join in, read from two texture arrays (`gNearC`, `gNearD`): `trail` (stony soil), `grit` (loose gravel) and `broken` (cracked asphalt). The fourth channel of the colour is the height.

- Soil turns into `trail` between 17 and 9 m, with two parallax steps below 9 m. The steps read one mip by `textureLod`, which is much cheaper than a full anisotropic read and looks the same.
- Each scan is read only where its weight can be above zero. Reading all of them everywhere cost about 0.8 ms at 1080p on an M4 Max.
- Gravel gathers where wind and rain leave it: along the kerbs, at the foot of walls (`gFoot`, distance to the building boxes), around the heaps and in the worst cracks.
- The road edge and a few patches are `broken`. Its cracks are darker and lower than the slabs, so water and gravel stay in them.
- Puddles: the level of the mask is moved by three octaves of warped noise and by the height of the stones, the shore is a wide damp zone instead of a pale line, and the asphalt around it is darker and smoother. Where the ground is wet but not flooded it shows a blurred copy of the mirror picture (mip 3 to 4.6).
- The relief of the asphalt is read 1.1 mips softer than its colour (last argument of `gTap`), and the extra fine relief ends at 5 m. In the low sun, grain of one pixel crawled while the camera moved slowly: after lining up two frames, 14.7 grey levels were left in the sunlit asphalt at 3 m. Now it is 9.2, with the start version at 7.1 and two thirds of today's contrast.
- The wet sheen needs the mirror even when no puddle is in view. `WET` in `mirror.ts` holds two boxes for the road and the plaza, so that the sheen does not switch off in one frame.

## Kerbs, rubble and litter

`scene.bin` still holds the old kerbs and heaps. `sweep` in `dress-stone.ts` takes their triangles out of the index while loading and notes where kerb stones stood. The collision boxes are unchanged.

- Kerbs: metre long stones with a rounded front edge, two to six chips cut by spheres, broken ends cut by planes, and their own height, lean and shade.
- Only the stones within 14 m of the camera are drawn with their chips (596 triangles each), the others as plain blocks (32). Pebbles and cartridge cases are drawn within 24 m. `dress-window.ts` sorts the pieces by z and moves a draw range over the index buffer, so nothing is rebuilt and no buffer is uploaded. Both distances grow by 2.5 behind a scope. At those distances a chip is about one pixel. Both kinds of a stone read the same piece of the texture (`seed`, `runs`): without that the plain stones were up to half brighter, and every stone changed its brightness in one frame at 14 m.
- Heaps: a mound of gravel with broken slabs, bricks and bent bars on top.
- 46 cartridge cases, leaves and papers lie along the kerbs and walls, weeds grow at wall feet and in kerb joints. Everything is one of eight merged meshes.

## Shift board

`dress-flaps.ts` hangs a split flap board above the serving hatch of the canteen: 2.2 x 0.88 m, its top centre at (19.5, 3.235, 28.45), just below the ceiling beam, facing -x. It lists the staff shifts of Meridian, all of them at 07:42.

- Every letter is an upper and a lower half with a slit between them. Where the old and the new entry differ, a third half hangs on the hinge: its front carries the old letter, its back the new one.
- The last digit of every row hangs between 2 and 3. The third row stopped while it changed from REPAIR to ARCHIVE, and the flaps are further round on the left than on the right.
- The letters are 64 x 76 px cells of `litter.webp` in the order of `GLYPHS`. `GLYPHS` in `tools/world/litter.py` must stay the same string.
- The frame uses the probe material and the flaps the decal material of the litter, so no new shader is compiled. Both belong to the canteen's interior and are hidden with it. They add two draw calls and about 1,000 triangles.
- Three roof sheets of the dormitory have come loose at z 17.1, 22.9 and 28.3.

## Worn surfaces

- Roofs: sheets of 0.96 m with their own shade, rows of screws, missing screws with a rust run below, rust at the laps and along the eaves, and dents that bend the light.
- Plaster: chips at the corners of buildings, along the foot and in patches (the noise offset 166 puts two of them beside the dormitory entrance), with the bricks of the `worn` scan inside and a shaded edge; rain streaks below sills and eaves.
- Indoor wood: the warm grade of the rooms turns any warm brown into orange. Props in `MUTED` are pulled toward a neutral brown by the given share (20 is all of it).
- Terrazzo is laid in two tones, 0.48 m tiles, with lighter wear in the middle of the room.

## Cost of clocks, stones and near ground

- Download: 4.67 MB (near ground scans 3.48, brass and enamel 0.52, dials 0.57, litter and letters 0.07, decals 0.03).
- Stones, heaps, pebbles, weeds, papers, the board and all clocks together: about 480,000 triangles and 30 draw calls over all passes, and 0.5 to 0.7 ms of GPU time at 1920 x 1080 on an Apple M4 Max, found by hiding the two groups. Runs on that machine differ by about 0.5 ms. It was not measured on other hardware.
- The cost of the ground and wall shaders cannot be found by hiding something. Compare two builds for that.

## Lab

`lab/world.html` has 18 shots. Query parameters: `exposure`, `nofog`, `dummies` (two test objects lit by `light()`), `walk` (moves the camera while the bench advances).

## Known gaps

- Trucks, dead trees, shrubs, lamps and part of the furniture are built in code.
- Bounce light and window daylight are baked at half the atlas resolution to keep the bake near ten minutes.
- Furniture and props are lit by probes only, so they have no baked self-shadowing finer than the 0.75 m grid.
- Window sills have no colliders.
- Interiors are sparser than a lived-in building, and the code-built furniture is boxy.
- Small props use 512 px textures.
- Textures reach the GPU uncompressed, about 1 GB with mipmaps.
- The clear line along the street is 140 m at eye height.
- Distant scenery has no shadows. The light column of the core writes no depth, so depth-based fog treats it as sky.

## Traps

- A run of triangles has to start at an even one. Offsets into an index buffer of 16 bit numbers must be a multiple of 4 bytes on Metal, or the browser copies the buffer for every new offset.
- `asset()` returns a relative path. The world loader resolves it against the site root when the page is under `lab/`.
- `steel_frame_shelves_01` ships at ten times its size.
- Fetch the outputs in the same run as the bake when building on a remote machine.
- A surface made with `Forge.grid` faces along d/du x d/dv. Leaves and papers were invisible until their grid was turned around, because the materials cull back faces.
- `Forge.quad` takes its winding from the first three corners. A ring whose first three points lie on a line turns black. Use `lid`.
- Never read `dFdx` inside a branch that depends on the pixel. Scale the derivatives taken before the branch.
- The lab adds its own fog and ACES curve. The world itself sets no fog and no tone mapping. The lab uses exposure 1.0 outdoors and 1.6 indoors.
