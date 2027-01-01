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
| `lighting.ts` | Per-room lamp balance and colour, extra lamps over tables, wall lamps, daylight openings |
| `furniture.ts`, `dress.ts` | Code-built furniture and the per-room dressing recipes |
| `cover.ts`, `nature.ts` | Sandbags, barriers, walls, crates, truck, rubble, poles, fences, dead trees, shrubs, rocks |
| `town.ts`, `grounds.ts`, `beyond.ts` | The eight buildings, the outdoor layout, distant scenery and the core |
| `nav.ts`, `checks.ts` | Walkability flood fill and placement checks |
| `build.ts`, `pack.ts` | Atlas packing and binary output |

Each placed object is recorded in `public/world/manifest.json` with its family, support and collider. The checks fail on floating objects, objects in doorways, unreachable or blocked spawns, spots and rooms, colliders away from their shape, buildings with fewer than two entrances, and spawns of opposing teams that see each other. Spots that end up inside geometry are moved to the nearest free cell.

## Facades

`facade.ts` and `lighting.ts` run after the town and the grounds are composed and never draw from `site.dice`, so furniture, colliders, panes and staged takes stay exactly as they were. Facade pieces add no colliders. Deep projections sit above head height or on the upper storey, and faces with outside stairs or the walkable balcony are left clear. Large pieces are lightmapped and cast sun shadows from both sides.

The sun stands 18 degrees up, so a horizontal eave of depth d throws a vertical wall shadow of about d × tan 18°, roughly a third of its depth (0.32 d). Vertical fins, window boxes and pilasters carry most of the cast shadow on the sunlit north and west faces; eaves and canopies read mainly through baked sky occlusion.

The canteen's main sign hangs on the tall wall under the high side of its shed roof, above the entrance awning.

## Files (`public/world`)

- `level.json`: the `Level`.
- `scene.json`, `scene.bin`: merged static geometry (zlib deflate). Positions and UVs are float32, normals int8, tint and info uint8, lightmap UVs uint16.
- `props.json`, `props.bin`, `props/`: prop library with uint16 positions, merged per building at load. Textures are 1024 px for large props and 512 px for small ones.
- `surfaces.json`, `surfaces/`: `_c.webp` colour and `_d.jpg` (normal x, normal y, roughness). 2048 px for hero surfaces, 1024 px otherwise.
- `ground.bin`: 1024 x 1024 mask over 160 m (road, paving, puddle, track).
- `light.webp`, `groundlight.webp`, `probes.bin`, `light.json`: baked light.
- `sky.jpg` (4096 x 2048), `sky.hdr` (1024 x 512), `sky.json`, `decals.webp`, `leaves.webp`.

## Sky and sun

`table_mountain_1_puresky` was chosen over `table_mountain_2_puresky` (7.2 degrees), `wasteland_clouds_puresky` (7.6), `qwantani_sunset_puresky` (6.2) and `kloofendal_28d_misty_puresky` (28.7, no cloud structure). Its sun is at 12.9 degrees. The panorama is mirrored, turned and stretched so the sun stands 18 degrees up and 38 degrees west of -z. The rotation is baked into the pixels, so `backgroundRotation` stays 0.

`sky.jpg` stores sRGB(light / range) and `scene.backgroundIntensity` restores the range. `sky.hdr` has no sun disc and feeds both `scene.environment` and the Cycles world.

The sun is a `DirectionalLight` with a 4096 shadow map over 80 x 80 m, centred 24 m ahead of the camera and snapped to texels. It reaches about 64 m ahead across the sun and much further along it. `sun.shadow.bias` is -0.00012, a depth-only offset in the shadow map's depth units. `sun.shadow.normalBias` is 0.025 m (2.5 cm), pushing the lookup along the surface normal. The normal bias sets the shadow offset; an earlier 12.8 cm value detached the shadows of small overhangs. `sun.shadow.map` and `sun.shadow.matrix` are the standard three.js ones. `toggle('shadows')` changes `shadow.intensity` so the map stays allocated.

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

All architecture shares one material per lighting mode through texture arrays, and props are merged per building. Interiors beyond 50 m are hidden, small and glass props beyond 22 m, and interiors beyond 15 m stop casting shadows. Distant rocks are split into eight sectors so that most are culled. Distant terrain, scenery and the core use an unshadowed analytic light.

Puddles share one planar reflection at y = 0, full resolution, half float, 4x MSAA, with an oblique near plane. The pass is skipped when no puddle within 90 m is in view. Rain ripples follow `frame.time`. The ground, decals, foliage and everything floating above the core sit on `UNMIRRORED_LAYER`. Distant scenery gets its own distance haze inside the reflection (`wInMirror`), because the stage's fog does not reach that pass.

The puddle channel of the ground mask is blurred at load. Shores follow that field plus one slow wave and are antialiased with `fwidth`. Surface blends use a blurred mip of the albedo, never single texels. Asphalt has reduced relief and albedo contrast, a roughness floor that rises with distance and compressed direct specular, which removes sparkle.

The broken rings above the core are cut from the `far` and `glow` index buffers at load (`core.ts`) and replaced by two gently tilted rings and 28 slabs in small clusters (`horizon.ts`). Nothing in `public/world` changed.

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

Before the culling was tightened, the worst of all 18 shots was 69 calls and 1.71M triangles in view, and 120 calls and 3.39M triangles per frame. Loading took 7 to 10 s on the capture machine. Frame times on a GPU were not measured.

## Lab

`lab/world.html` has 18 shots. Query parameters: `exposure`, `nofog`, `dummies` (two test objects lit by `light()`), `walk` (moves the camera while the bench advances).

## Known gaps

- Trucks, dead trees, shrubs, lamps and part of the furniture are built in code.
- Bounce light and window daylight are baked at half the atlas resolution to keep the bake near ten minutes.
- Furniture and props are lit by probes only, so they have no baked self-shadowing finer than the 0.75 m grid.
- Facade overhangs, balconies on the upper storey and canopies have no colliders.
- Interiors are sparser than a lived-in building, and the code-built furniture is boxy.
- Small props use 512 px textures.
- Textures reach the GPU uncompressed, about 1 GB with mipmaps.
- The clear line along the street is 140 m at eye height.
- Distant scenery has no shadows. The light column of the core writes no depth, so depth-based fog treats it as sky.

## Traps

- `asset()` returns a relative path. The world loader resolves it against the site root when the page is under `lab/`.
- `steel_frame_shelves_01` ships at ten times its size.
- Fetch the outputs in the same run as the bake when building on a remote machine.
- The lab adds its own fog and ACES curve. The world itself sets no fog and no tone mapping. The lab uses exposure 1.0 outdoors and 1.6 indoors.
