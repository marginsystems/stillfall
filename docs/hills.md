# Hills

The land beyond the town and the research outposts on it. `createHorizon` in `src/view/world/horizon.ts` calls `createHills` and forwards `update(time)`. Everything is generated at load; no files are added to `public`. The sky, the bolt and the broken clock above the land are in `docs/sky.md`.

The old terrain came from `height()` in `land.ts`, where two narrow thresholds raised the ground by 55 m and 50 m almost at once. That gave sheer stepped mesas with nothing on them and no shadows.

## Parts

| File | What it holds |
| --- | --- |
| `hills-land.ts` | The layout of hills, passes, terraces and building pads, and `relief(x, z)` |
| `hills-field.ts` | The polar height grid, per-vertex sun shadow and sky occlusion, and lookups on the drawn surface |
| `hills-shade.ts` | Light, haze and the materials for terrain and structures |
| `hills-kit.ts` | A small mesh builder that merges everything into one geometry |
| `hills-parts.ts` | Buildings, masts, domes, dishes, radar heads, cable car parts, trucks |
| `hills-ways.ts` | Switchback roads, the viaduct and cables |
| `hills-nature.ts` | Groves of scrub and trees, poplars, rock outcrops, and bare trees along the rim in front of the machine |
| `hills-roots.ts` | The feet of the baked dead trees at the edge of the town |
| `hills-litter.ts` | Stones, dry tufts, brush and the soil around the trees, drawn in the rifle scope only |
| `hills-glow.ts` | Lamp and beacon glows and drifting smoke |
| `hills.ts` | Placement of every site and the moving parts |

## Landform

Bearings are degrees clockwise from -z, so 90 is +x. Each hill is a capsule-shaped ridge with a long concave approach, a rounded crown and spurs that run down its fall line. Hills combine with a smooth maximum. Foothills sit at 350 to 500 m, the main ridges at 550 to 750 m (60 to 150 m high), a second range near 1.1 km and a sharper far range near 2 km.

`height()` in `land.ts` is unchanged because the baked scenery in `tools/world/beyond.ts` stands on it. `relief` returns exactly that height within 222 m of the centre, within 12 m of the pylon line, within 12 m of the three chimneys and within 24 m of each cooling tower, then blends out. The cooling towers count only where x is below -190 m, z is below -30 m and the distance from the centre is under 560 m. Around each cooling tower the old cliff is levelled toward the height at the tower's centre, so the tower stands on a shelf.

The corridor to the core stays flat within 8 degrees of its bearing and within 340 m of the core. Beyond that edge the ground may rise only gradually, which avoids a cut wall. Behind the core the far range is kept low.

## Sites

| Bearing | Site |
| --- | --- |
| 23 | Observatory with two domes, a lab and a mast, reached by a gravel track with three lamps and one truck |
| -52, -66 | The two cooling towers, rebuilt here because the baked ones were flat silhouettes |
| 34 | Outpost on a terraced bench with a water tower and a smoking stack |
| 70 | Five radio telescope dishes along a ridge |
| 86 to 108 | Cable car from a lower station to a summit station and mast |
| 130 | Rotating radar and a radome |
| 152 | Hamlet on terraces with tanks and a stack |
| 180 | Road through the southern pass, lined with poplars, under an arched viaduct |
| -164 | Radar station with a switchback road |
| -138, -76 | Relay masts |
| -112, -99 | Second observatory with a switchback road and a small settlement below |
| -30 | Relay station with a radome, two masts and a radar, seen against the sun |

Structures are drawn 1.2 to 1.6 times life size and thin members are thickened so that they read from 400 to 800 m. Wind turbines were left out as out of period.

## Light

- The shade side is lit by the storm photograph itself: `skyBlur` reads it 7 mip levels down in the direction of the surface. Slopes that face away from the gap get the dark steel of the storm, slopes that face it get its amber. With one even sky colour every far slope had the same pale blue grey.
- `hBeam` lays cloud shadow over the land: two octaves of noise between 10 and 100 percent sun, with two fixed windows on the observatory hill and the cooling towers, so those two landmarks always catch light.
- The cooling towers have their own surface (`KIND.shell`): casting rings every 2.4 m with a tone per panel, rain streaks that run down from the rim, a damp foot, and legs with a dark core behind them. `trimCrown` removes the baked ones. The lining inside the rim keeps 2.6 m of distance from the wall: with 0.4 m the two fought for depth at 450 m and flashed bright specks. The pattern is mirrored at the two outlines seen from the town, so no seam shows where the angle wraps.
- Roads are one thin gravel strip, a quarter of the old width, in the colour of the soil around them. Terraces keep 22 percent of their old step. Both used to read as hard pale stripes.
- Lamps are warm, small (at least 0.32 percent of the picture height) and few: one to three on a road.
- The landform is sampled on every second ring and side of a 512-sided polar grid and filled in with a Catmull-Rom midpoint. Terraces and pads are applied at full resolution.
- Sun visibility is marched toward `wToSun` over a 224 x 224 copy of the grid with a soft edge. Sky occlusion is the mean horizon angle in six directions at three distances. Both are computed for a quarter of the vertices and interpolated.
- The same per-vertex data carries vegetation (noise plus hollowness) and the terrace mask.
- The terrain shader blends soil, dry grass, scrub and rock by slope and height. Rock has tilted strata, fine laminae and downhill rills that also bend the normal. It reuses the `rock`, `steppe` and `dirt` maps the world already loads.
- Inside 200 m the old shading is kept and it crossfades to the new one by 330 m.
- On top of the stage fog, a light extra haze grows from 500 m to 2.3 km and pools in low ground, capped at 9 percent. It was 32 percent, and together with the fog it hid all rock.
- Slopes beyond 1.2 km carry darker thickets and stronger gullies, because the fog takes a third of their contrast. In the puddle reflection (`wInMirror`) the same haze as `wFar` is added.
- Glows are additive quads with a minimum size on screen. They are drawn after the fog and dim themselves with distance. Smoke uses normal blending on a large bounding sphere, so the stage fogs it.

## Through the scope

The rifle scope magnifies 4.5 times. A slope 100 m away then has 2.4 cm per pixel, the same as ground at 22 m with the naked eye, and the old shading had nothing finer than a 25 m wide scan to show there.

- Everything here hangs on one number, `vScope`: 0 up to 2.4 times magnification, 1 from 4 times (`SCOPE` in `src/view/render/tune.ts`, read from `projectionMatrix[1][1]` in the vertex shader). Without the scope every branch is skipped, so the picture stays as it was. The sights of the other weapons stay below the limit.
- The distances that choose the scale of the ground textures are divided by the magnification. Near the town the soil gets grain from `steppe` and `dirt`, gravel patches from `rock`, and both bend the normal. This fades with the real size of a pixel on the ground (5 to 17 cm), so nothing finer than a pixel is drawn. The gravel is read twice, turned by 37 degrees and at another scale, and mixed by noise: with one reading its rows repeated every 2.3 m across a whole slope.
- Slopes beyond 330 m get coarse relief from scans 17 to 29 m wide. Leafy blobs of the groves get leaf grain and a ragged outline (`discard` near the silhouette).
- `hills-litter.ts` strews stones and tufts from 83 to 192 m, densest at the foot of the slope and in the direction of the street, and brush on the far hills below the machine. It is a draw call of its own with the terrain's program, so nothing compiles during play. Each stone lies on a small piece of ground that carries its shadow: same shading as the terrain, so its edge cannot be seen. The draw range is empty without the scope. While the scope opens, the pieces rise out of the ground between 2.4 and 4 times magnification, in the same few frames in which the whole picture grows to 4.5 times.
- The haze of the stage is 35 percent weaker in the scope (`scopeClear` in `air.ts`). At 1.5 to 1.9 km, where the slope under the machine lies, it left only 1 to 2 percent of contrast, and no texture could show.

The dead trees at the edge of the town are baked into the `far` mesh. They ended in a flat cut 20 cm below the height function, while the drawn ground is a mesh with rings 7 m apart and can lie 16 cm lower or higher. `growRoots` finds each trunk in the baked mesh by its shape (a closed ring of seven corners, 15 to 34 cm in radius, 20 cm below `height`), so a new bake needs no list of positions. It adds a flared foot with five toes that follows the drawn ground on every side and ends 12 cm inside it. A mound of soil, stones, tufts and a soft shadow away from the sun come with the scope.

Traps:

- The first 16 rings of the field are square, not round. `at` takes them as round and is wrong there by 16 cm on average and by up to 1.15 m between the axes. Use `foot` for anything that stands on the ground inside 220 m.
- `aShade.w` above 1.5 marks a piece of litter: 3 ground with a shadow, 5 stone, 7 tuft, 9 brush. Terrain stays between 0 and 1.

## Motion

`update(time)` drives blinking beacons, smoke, turning radar heads, two cable car cabins and the trucks with head and tail lights. It follows game time, so everything stops when time stops.

## Cost

- 281k triangles without the scope: 184k terrain, 92k for structures and vegetation, 5k for the feet of the trees. The litter adds 197k in the scope. The storm round added 16k: the cooling towers, the trees on the rim and the shrubs in front of the machine.
- Five draw calls, as before: terrain, static structures and vegetation, moving parts, smoke, glows. The litter is a sixth one, in the scope only.
- Building everything takes 125 to 230 ms in Node, including the land. Roots and litter add about 60 ms.
- The litter is not drawn in the puddle reflection.
- Time per frame for the scope round, M4 Max, 1080p, eight runs each of the old and the new build in turn: `lead` 9.21 ms before and 9.40 ms after (median). `snipe` (14.1 and 13.8 ms) and `open` (18.4 and 17.8 ms) differ by less than the noise, because other programs used the graphics chip at the time. In an earlier quiet pass, without the leaf outlines, `snipe` cost 0.2 ms more and `open` 0.1 ms. Not measured on an NVIDIA card.
- `open` before and after, with the rain in the same phase: mean difference 0.02 of 255, 25 of 2 million pixels differ by more than 24.
- Between 300 and 900 m, 5 percent of sampled ground is steeper than 45 degrees, against 11 percent in the first terrain.

## Checks

`node --test test/hills.test.ts test/hills-litter.test.ts`. After `npm run build`, `node tools/hills/capture.ts shots/hills 960x540 open,lead n,e,s,w` captures game frames without the HUD and free views. A view can also be `bearing:fov:height@seconds`.

## Known gaps

- Rocks and buildings are built in code and look simple through the rifle scope.
- Structures do not cast shadows on the terrain, and the baked chimneys, towers and pylons still have none.
- Roads lie on the surface and are not cut into it. Trucks turn around on the spot at each end.
- The terrain is one unculled mesh, drawn again for the puddle reflection.
