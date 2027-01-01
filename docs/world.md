# World

Meridian, a 1970s research town on a red steppe. The playable square is 140 x 140 m with flat ground at y = 0. The main street runs along z. Team 0 spawns at +z, team 1 at -z, both behind blast walls. The breached core stands 1.1 km away toward -z.

## Rebuild

Run on a Linux machine with 8 cores.

```sh
bash tools/world/assets.sh                 # download and process Poly Haven sky, surfaces and props
bash tools/world/make.sh --draft           # quick bake, about a minute
bash tools/world/make.sh --budget 330 --samples 200
node tools/world/early.ts                  # level.json and placement checks only
node tools/world/credits.ts                # docs/credits-world.md
bash tools/world/shoot.sh opening+lab 960x540
```

`REPAINT=1` repaints decals and foliage. Downloads are cached in `/tmp/stillfall-cache`. `tools/world/thin.ts` loads meshoptimizer 1.1.1 from `/tmp/mo`, so it is not a project dependency.

## Generators (`tools/world`)

| File | Role |
| --- | --- |
| `mesh.ts`, `looks.ts` | Mesh builder with transforms, lightmap charts and the material palette |
| `walls.ts`, `building.ts` | Walls with openings, reveals, sills, lintels, frames, doors, plinths, skirting; storeys, slabs, roofs, parapets |
| `parts.ts` | Stairs, railings, lamps, awnings, drainpipes, cables, pipes, vents, lattice masts |
| `furniture.ts`, `dress.ts` | Code-built furniture and the per-room dressing recipes |
| `cover.ts`, `nature.ts` | Sandbags, barriers, walls, crates, truck, rubble, poles, fences, dead trees, shrubs, rocks |
| `town.ts`, `grounds.ts`, `beyond.ts` | The eight buildings, the outdoor layout, distant scenery and the core |
| `nav.ts`, `checks.ts` | Walkability flood fill and placement checks |
| `build.ts`, `pack.ts` | Atlas packing and binary output |

Each placed object is recorded in `public/world/manifest.json` with its family, support and collider. The checks fail on floating objects, objects in doorways, unreachable or blocked spawns, spots and rooms, colliders away from their shape, buildings with fewer than two entrances, and spawns of opposing teams that see each other. Spots that end up inside geometry are moved to the nearest free cell.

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

The sun is a `DirectionalLight` with a 4096 shadow map over 72 x 72 m, centred ahead of the camera and snapped to texels. `sun.shadow.map` and `sun.shadow.matrix` are the standard three.js ones. `toggle('shadows')` changes `shadow.intensity` so the map stays allocated.

## Bake

Cycles on CPU, 6 bounces (5 diffuse), indirect clamp 1.5. Two passes are summed: INDIRECT with sun, sky and lamps, then DIRECT with the sun hidden. Values are the radiance of a white diffuse surface; the shader multiplies by PI to get irradiance.

- Building shells: one 2048 atlas, 16 texels/m indoors, about 10 outdoors, 3 texels of padding per chart.
- Ground: a separate 1024 map over 160 m.
- Cleaning per chart: firefly clamp against the local mean, light blur, OpenImageDenoise, edge dilation.
- Encoding: `stored = (v / range) ^ (1 / 2.4)`. Load without colour conversion and with `flipY = false`.
- Lamps: 110 W per unit of `power`, mostly a downward spot with some omni spill.
- `light.json` carries the stamp of the geometry it was baked for.

Final bake: 193 samples for the atlas (half that for the direct pass and the ground), 128 samples per probe direction, 366 s on 8 cores, range 0.8. Median luminance: atlas 0.109 (95th percentile 0.415), ground 0.386, indoor probes 0.086 (90th percentile 0.192), outdoor probes 0.330. An upward probe in open sky measured (0.391, 0.391, 0.432) against the expected (0.395, 0.395, 0.435).

## Probes

Grid origin (-72, 0.6, -72), spacing (1.5, 1.15, 1.5), 97 x 7 x 97 probes. Six hemispheres per probe are reduced to L1 spherical harmonics per colour channel. There are two volumes on the same grid, one filled only from outdoor probes and one filled per room. A lookup inside a room is clamped to the probes inside that room, so light does not cross walls. Static geometry knows its room per vertex; `light()` finds the room per fragment.

`light()` replaces indirect diffuse with probe irradiance and scales environment reflections by local brightness. Indoor light gets a gain of up to 1.5 in dark areas (`LOOK` in `src/view/world/index.ts`). `ambient()` returns the same lifted value. Materials marked `userData.body`, which soldiers use, get extra fill and a sky-coloured rim so figures stay readable against the sun.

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

Before the culling was tightened, the worst of all 18 shots was 69 calls and 1.71M triangles in view, and 120 calls and 3.39M triangles per frame. Loading took 7 to 10 s on the capture machine. Frame times on a GPU were not measured.

## Lab

`lab/world.html` has 18 shots. Query parameters: `exposure`, `nofog`, `dummies` (two test objects lit by `light()`), `walk` (moves the camera while the bench advances).

## Known gaps

- Trucks, dead trees, shrubs, lamps and part of the furniture are built in code.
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
