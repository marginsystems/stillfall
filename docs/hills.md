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

## Motion

`update(time)` drives blinking beacons, smoke, turning radar heads, two cable car cabins and the trucks with head and tail lights. It follows game time, so everything stops when time stops.

## Cost

- 276k triangles in total: 184k terrain and 92k for structures and vegetation. The storm round added 16k: the cooling towers, the trees on the rim and the shrubs in front of the machine.
- Five draw calls, as before: terrain, static structures and vegetation, moving parts, smoke, glows.
- Building everything takes 125 to 230 ms in Node, including the land.
- Between 300 and 900 m, 5 percent of sampled ground is steeper than 45 degrees, against 11 percent in the first terrain.

## Checks

`node --test test/hills.test.ts`. After `npm run build`, `node tools/hills/capture.ts shots/hills 960x540 open,lead n,e,s,w` captures game frames without the HUD and free views. A view can also be `bearing:fov:height@seconds`.

## Known gaps

- Trees, rocks and buildings are built in code and look simple through the rifle scope.
- Structures do not cast shadows on the terrain, and the baked chimneys, towers and pylons still have none.
- Roads lie on the surface and are not cut into it. Trucks turn around on the spot at each end.
- The terrain is one unculled mesh, drawn again for the puddle reflection.
