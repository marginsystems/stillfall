# Sky, lightning and the broken clock

The storm over Meridian stopped at 7:42 while it was breaking. Everything above the ridge belongs to that sentence: a cloud deck with one lit gap, a bolt that never finished, and the machine it struck.

## Parts

| File | What it holds |
| --- | --- |
| `src/view/world/storm-sky.ts` | The dome with the photograph, the drawn sun, and the cloud lit from inside |
| `src/view/world/storm-bolt.ts` | The bolt as one upright card |
| `src/view/world/regulator-core.ts` | The machine, its two hands and sixteen hanging pieces as cards in one mesh |
| `src/view/world/storm.ts` | The clock of the storm: charge in the clouds, light along the bolt, hands |
| `src/view/world/core.ts` | Takes the old core and the old cooling towers out of the baked far mesh |
| `tools/world/sky.py` | Panorama to `sky.webp`, `sky.hdr`, `sky.json` |
| `tools/hills/core.py`, `pack.py` | Model and path traced pictures of the machine, packed into `sky.core.webp` |
| `tools/hills/bolt.py` | Grows the bolt and paints `sky.bolt.webp` |

## The photograph

Source: [Cedar Bridge Sunset 1](https://polyhaven.com/a/cedar_bridge_sunset_1) at 8K, Poly Haven, CC0.

- It is mirrored and turned so its sun stands at the baked azimuth of -128.01 degrees. Its sun was measured at 8.5 degrees of elevation and the bake needs 18, so the sky is lifted around the sun and eases back to the photograph further away. The sun disc, its glare and the star of the lens are taken out. The shader draws the sun itself.
- The foreign skyline is measured per column and left below the horizon.
- Relief in the cloud is made stronger on a log scale with an edge keeping filter, so the towers get depth without halos.
- The colour is set by hand: steel in the storm, amber only where the sun reaches the cloud, ember close to the horizon. The photograph alone was violet.
- `sky.webp` is stored as `light = 0.01 * 2 ^ (9 * code)`. With sRGB steps the dark cloud broke into coloured patches. `SKY_CODE` in `storm-sky.ts` and the values in `sky.json` must match, a test checks it.
- The light the sky sends onto flat ground (its irradiance) is 0.62 against 1.25 before. That is on purpose: a storm is darker than a pale evening, and with the old level the cloud washed out again. The light bake is untouched, `sky.json` still carries the sun and the irradiance of the bake. Only reflections and the puddles got darker.

`WORLD_CACHE=<folder> python tools/world/sky.py` rebuilds it. All settings are the `sky` entry of `tools/world/sources.json`, which `fetch.py` reads too.

## The bolt

It is grown with dielectric breakdown, using the fast form of Kim, Sewall, Sud and Lin (2007): every occupied cell is a charge, the next cell is drawn with a chance of `field ^ 2.6`, and charges of the other sign pull the leader toward the machine. The cells are then freed from their grid and every segment is split with a sideways offset in proportion to its length. Seed 11 was picked by eye.

One texture holds three things: red is the channel, green the square root of its halo, blue the moment the leader arrived there, from 0 in the cloud to 1 at the machine. Side branches count on from their fork, and the longest path sets the scale, so no tip is cut off at 1.

- In normal time it stands still, apart from a shimmer of 4.5 percent.
- In stopped time (`frame.slow`) three soft waves of light crawl down the channel, each needs about four seconds. The cloud flares where a wave is born and the machine where it lands.
- The halo follows a strongly blurred arrival time. With the sharp one, the borders between two branches showed as pale wedges with hard edges.
- It is additive and drawn at the depth of the sky, so every ridge, roof and wire covers it. The puddles show it because the mirror draws the sky group too.

## The machine

A ring of 400 m with twelve lit slits, two lattice hands at 7:42, a cracked reactor as its foot, and concrete claws that held it. It was modelled in Blender and path traced with the town's sun, seen from the town. The sun stands 20 degrees further to the side than in the town, so the ring gets a light and a shadow side.

- It is drawn as flat cards at the depth of the sky. It is more than a kilometre away and the town is 150 m wide, so a card cannot be told from a model, and the whole thing costs one draw call and 38 triangles.
- The depth matters. At its real depth the stage fog and the far tint turned the steel milky blue.
- The card carries its own haze: 28 percent near the ground, 4 percent at the top, in the colour of the sky behind it.
- A second picture holds the light of the bolt alone. It follows the strength of the bolt, so the inner rim brightens when a wave lands.
- In stopped time the hands run, the minute hand 12 times as fast as the hour hand. The pieces drift up to 10 m and turn by up to 18 degrees, slowly. A few centimetres would be invisible: one pixel is about 1.2 m out there. When time starts again a damped spring brings the hands back to 7:42.
- `trimCrown` takes two things out of the baked `far` and `glow` meshes at load, and nothing else: the whole old core (shell, ribs, rings, arms, foot and blocks, 16,848 triangles) and the two old cooling towers (2,240 triangles), which `cooler` in `hills-parts.ts` builds again on the same spots. It reaches 560 m around the core. The houses, water towers, chimneys and dead trees at the edge of the town stand more than 900 m from it, so all of them stay. Only the power line runs into that circle, and its own band keeps every mast and cable.

Rebuild: `blender -b -P tools/hills/core.py -- <folder> 2048 224`, then `python tools/hills/pack.py <folder>`.

## Cost

Measured on an M4 Max at 1920 x 1080 with both browser lanes held, 90 frames each, twice in turn, before and after this round with nothing else changed. The time covers the whole frame: one step of the game, the drawing and the wait for the graphics chip.

| View | Before, ms | After, ms |
| --- | --- | --- |
| Street (`open`) | 11.6, 11.4 | 12.0, 11.3 |
| Plaza (`warden`) | 14.0, 14.0 | 13.8, 13.8 |
| Scope (`snipe`) | 17.3, 14.4 | 14.1, 14.2 |

Two equal runs differ by more than the two versions do. An NVIDIA L4 was not measured.

Loading takes as long as before: 2.58 s against 2.60 s, the median of six loads each on the same Mac.

## Size

| File | Bytes | Before |
| --- | --- | --- |
| `sky.webp` (was `sky.jpg`) | 727,824 | 465,573 |
| `sky.hdr` | 878,845 | 2,097,202 |
| `sky.core.webp` and `.json` | 384,304 | none |
| `sky.bolt.webp` | 62,222 | none |

Together about 0.5 MB less than before.

## Traps

- `h.advance(seconds)` in the capture tools draws only the last step, so the bolt and the hands barely move in a single still. Film every frame to judge stopped time.
- The dome is not fogged. `AIR_MIX.skyBand` lays a thin band at the horizon over it, and a strong band washes out the gap.

## Known gaps

- The cards face the town. From a free camera high above the town or far to the side the machine would look flat.
- The cloud does not move in stopped time, only its light does.
