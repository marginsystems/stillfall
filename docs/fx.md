# Effects

`loadEffects` in `src/view/fx/index.ts` puts everything under one group named `fx`. All motion advances with `frame.dt`. Output is linear HDR with premultiplied alpha, and the alpha channel of the target is left alone.

## Parts

| File | What it holds |
| --- | --- |
| `light.ts` | Shared uniforms, sun and ambient lookups, the pool of four point lights |
| `cover.ts` | Spatial hash of the solids and the top-down cover map |
| `rain.ts` | Rain, bullet tunnels, splash crowns, drips, indoor dust motes |
| `rounds.ts`, `wake.ts`, `metal.ts` | Tracers, bullet meshes, shock cone and wake |
| `smoke.ts`, `curls.ts` | Sorted six-way lit flipbook smoke and fire, curling smoke ribbons |
| `bits.ts`, `sheets.ts`, `flash.ts` | Sparks, embers, grit, drops, glints, liquid sheets, flashes, ripples, shockwaves |
| `bodies.ts`, `debris.ts`, `glass.ts`, `fracture.ts` | Rigid chips, splinters, casings and glass shards |
| `marks.ts` | Decals |
| `grab.ts` | Copy of the scene for refraction |
| `impacts.ts`, `bursts.ts`, `kit.ts` | The recipes for each event |

## How it works

- Every effect kind is one instanced draw call. Particles are written once into a ring buffer and moved in the vertex shader with closed-form drag and gravity, so they stay smooth at any `dt`. Empty pools are hidden.
- Smoke, fire, dust and the bullet wake use the flipbooks in `public/fx`, made by `tools/fx/smoke.py` and `tools/fx/liquid.py` (numpy, scipy, numba, pillow). `smoke.py` also writes `small*.webp`, which this game does not use. Noise and the decal atlas are generated at load.
- The cover map (512 cells, 1024 when `level.half` is above 90) stores roof height, the height below which the sun is blocked, an indoor flag and wetness. Solids marked `only: 'move'` are ignored.
- Rain is 9,000 drops at full speed. In slow motion three quarters of those remain, joined by 1,100 near drops and up to 2,400 that line the eight nearest bullet tunnels. Streaks are short and drops are capped at a small size on screen.
- Trails and wakes are kept thin and short, with no colour fringing in their refraction. Smoke and dust clear in roughly 60% of their earlier time. Blood is one small burst, a few drops and one short jet.
- The player's own pistol shot uses the `CANNON` row in `bursts.ts`, sized for the H-50 Maul hand cannon. Its flash is about 2.4 times as wide as before (0.18 m against 0.075 m), lasts about 85 ms, burns a deeper orange, and adds a hot core, two upward side jets, a halo and a stronger, slower light. Smoke comes with every shot, about 2.3 times larger and three times as dense, and drifts upward so it clears the sights. Pistols fired by soldiers keep the small flash.
- Sun light on effects is `sunColor * sun.intensity / PI`. A `sunColor` brighter than 1.25 is taken as already scaled. Emissive effects and the point lights are multiplied by a gain derived from sun and sky brightness, 1 on the stub stage and about 1.3 in the real level.
- Refraction reads a copy of the current render target, taken once per frame with `blitFramebuffer` just before the first refracting draw, and only in slow motion or during a shockwave. Without a single-attachment half float or 8 bit target it falls back to plain shading.
- Decals multiply the scene by up to 2x, so they keep the lighting underneath. They are only placed on solids or the ground and shrink near the edge of a face. Hits on hazards therefore leave no decal.
- Smoke cards bend along the floor and the wall they came from and are pulled toward the camera in depth. There is no depth-buffer soft fading.
- Only explosion smoke, flashes and trails stay on layer 0 and appear in reflections. The rest is on `UNMIRRORED_LAYER`.
- `rounds` and `update` may be called in either order.

## Pools

6,000 small particles, 420 smoke and 360 explosion puffs, 96 flashes, 16 shockwaves, 48 liquid sheets, 48 smoke curls, 160 decals, 700 chips, 300 splinters, 96 casings, 2,400 glass shards, 48 rounds of which 10 get a detailed wake.

## Guesses the contract forces

- `Round` has no `own` flag. A team 0 round counts as the player's when its `from` is within 1.5 m of a recent own shot or 1.6 m of the camera. Team 1 is always the enemy.
- Flesh and armor hits inside a 0.6 m column under the camera are taken as hits on the player and skipped.
- While a `hero` round flies, effects act as if `slow` were 1. For about two seconds after it lands, if `slow` stays at 1, rain is thinned so the depth of field does not fill the frame with bokeh.

## Cost

Measured in the assembled game on an NVIDIA L4 at 1280x720 with 4x MSAA, frame about 3.7 ms without effects:

- Rain at full speed or in slow motion: under 0.15 ms, within noise.
- One explosion plus ten impacts in view: about 0.7 to 0.8 ms.
- The four idle point lights are in both numbers.
- Draw calls: 3 to 4 idle, about 20 at most. Triangles: 35,000 to 100,000.
- CPU per frame averages 0.05 ms over the lab shots. Loading takes about 2 s on that machine including shader warmup, 5 s with software rendering. Assets are 1.7 MB.

## Traps

- The stage's depth of field during the bullet camera blurs everything that writes no depth, which includes the wake, droplets, glass and impact dust. Lower `blur` or composite effects after that pass to keep them sharp.
- Decals and dust sit on the collision boxes. Where the visible mesh stands in front of its box, they sink into it. Decals are pulled 4 cm forward in depth to help.
- `asset()` returns a relative URL that breaks under `/lab/`. `rooted()` in `textures.ts` works around it.
- Sample noise on long ribbons with a fixed mip level. Automatic selection gives visible steps between segments.

## Lab

`node tools/bench.ts fx [filter] [WxH]` captures the shots of `src/lab/fx.ts`. Add `&plain` as the query to drop the lab sky and ground dressing.
