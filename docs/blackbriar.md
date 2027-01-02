# Blackbriar

The receiver at the relay station is the landmark. It faces the southern approach. The two sides of the dish and the yellow rails of the crossing help you find your bearings from either end of the 140 m square.

Run the built game with `?map=blackbriar&mute` to start a solo session here. Drop the map parameter for the normal order. The [live match](online.md) decides the map for everyone in a room.

## Routes

| Line | What to expect |
| --- | --- |
| Centre | A broken dirt road leads between two trucks to the radio hut and the underside of the crossing. Water catches the light under the span. The low walls give short pauses on the approach. |
| High crossing | Two offset stairs lead up to a 3.6 m deck. The central teal plates screen one angle at a time. The open ends expose the climb from the side. |
| West | Pass the guard post and use the poles as a guide to the back door of the radio hut. The trees and boulders break the view across the trail. |
| East | Cut in by the workshop, or stay outside the clearing to reach the far stairs. The truck and its tank make a risky stopping place. |

Each team has ten starts tucked behind blast walls. The two wolves range from dens near (−49, −16) and (49, 16) in metres along X and Z. A pounce gives 0.61 seconds to move or shoot. A bite costs up to 8 health, leaves at least 1 and starts an eight-second recovery. Each wolf has 44 health. Killing one gives no match kill. A den can refill after 45 seconds when no living player is within 20 m.

## Making changes

- Place the buildings, cover, bridge, spawn banks and oaks in `tools/world/blackbriar.ts`. Keep routes to both stairs open. Room indices are local to this map.
- Change trail segments and radii in `src/sim/trails.ts`. Planting, floor shading and tree placement all use them. The [Greenery notes](grove.md) cover the five species, compressed texture layers and wind.
- Tune wildlife in `src/sim/wolves.ts`. The host owns bites and hits. The view interpolates two poses in `src/view/wolves.ts`. The [wolf credits](credits-wildlife.md) describe the rig and actions.
- The first map loads before the title. Its alternate loads once and stays available. The renderer switches the visible root, mirror, room data, masks, lamps and probe volume together. It shares the material library, sky and hills.

## Rebuild the wood and its light

Run these commands in order from the repository root on a Linux build machine after changing geometry, lights, the sky or tree positions.

```sh
bash tools/bpy-setup.sh
node tools/world/build.ts --blackbriar
/tmp/bake/bin/python -u tools/world/bake.py --blackbriar --samples 128 --budget 440
npm run check
```

Keep all nine files from `public/world/blackbriar/` together. The scene and light stamps must agree. The unbaked inputs are in `work/bake/blackbriar/`. Running without the map flag writes Meridian.

Cycles 4.4 bakes four diffuse bounces, a 4096 × 4096 atlas, a 1024 × 1024 floor and six opposing diffuse hemispheres at each probe. The bake measures the unobstructed upward response of the shared HDR and matches it to the sky used for Meridian. It approximates the canopy with clusters at each trunk. The game draws actual leaf shadows and direct sun. The outdoor lattice uses 1.5 m horizontal and 1.15 m vertical steps. Each room has its own finer grid. Exact counts, sample settings and per-room coverage live in `light.json`.

After rebuilding, check the dish from the opening, the lit space under the crossing, the room thresholds and both paths in motion. Scope across leaves and rails. Test a bite, a missed pounce, shooting and stopped time. Play through both map changes. Check a late join, intact panes and a fresh score after the board clears.
