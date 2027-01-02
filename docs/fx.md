# Effects

`loadEffects` in `src/view/fx/index.ts` puts everything under one group named `fx`. All motion advances with `frame.dt`. Output is linear HDR with premultiplied alpha, and the alpha channel of the target is left alone.

## Parts

| File                                                | What it holds                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `light.ts`                                          | Shared uniforms, sun and ambient lookups, the pool of four point lights          |
| `cover.ts`                                          | Spatial hash of the solids and the top-down cover map                            |
| `rain.ts`                                           | Rain, bullet tunnels, splash crowns, drips, indoor dust motes                    |
| `rounds.ts`, `wake.ts`, `metal.ts`                  | Tracers, bullet meshes, shock lines and wake                                     |
| `regulator.ts`, `clockwork.ts`, `brass.ts`          | The kill burst: the recipe, the clock part shapes, their metal and enamel        |
| `town.ts`                                           | A small picture of the town all around, for reflections on metal                 |
| `rehearsal.ts`                                      | Draws every effect once, unseen, while the title screen comes up                 |
| `smoke.ts`, `curls.ts`                              | Sorted six-way lit flipbook smoke and fire, curling smoke ribbons                |
| `bits.ts`, `sheets.ts`, `flash.ts`                  | Sparks, embers, grit, drops, glints, liquid sheets, flashes, ripples, shockwaves |
| `bodies.ts`, `debris.ts`, `glass.ts`, `fracture.ts` | Rigid bodies for clock parts, chips, splinters, casings and glass shards         |
| `marks.ts`                                          | Decals                                                                           |
| `grab.ts`                                           | Copy of the scene for refraction                                                 |
| `bubbles.ts`                                        | The border of held time in the live match                                        |
| `impacts.ts`, `bursts.ts`, `kit.ts`                 | The recipes for each event                                                       |

## The kill burst

`regulator(at, facing, dir, boss)` is called once for every kill by the player. The chest clock of the custodian bursts at `at`:

- Nine kinds of parts fly out: a great wheel with 34 teeth, five smaller wheels, three pinions, a balance with its hairspring, ten screws with a slot, seven ruby bearings in brass settings, the bezel with a coin edge, two blued hands and a bridge. A mainspring opens from 7.5 tight turns to 2.7 loose ones in the vertex shader. It is 0.022 of its radius thick and almost black. Blue shows only in its highlight. Wider and brighter it read as a blue drum.
- The dome breaks into shards of watch glass. They mirror the town, bend the scene behind them (a copy, see `grab.ts`) and have a shell-shaped bevel along the break. The enamel dial breaks into 16 to 20 pieces that carry their numerals, two of them large enough to read. More and smaller ones read as torn paper. Their edge is raw copper, their back grey enamel. Flat shards without bevel and edge read as paper triangles.
- Every kind is one instanced draw call, lit by the sun, the probes and the town picture. A burst adds 14 draw calls. All shapes are made in code in `clockwork.ts`: unit radius, axis along z, flat bevels with their own normals. There is no model file. The brass is aged and brownish: a cleaner alloy read as gold, or as orange plastic in the low sun.
- Heavy parts are slow and stay near the chest, small ones are fast and fan out. A part that would hang in front of the head moves aside (`spare`).
- The parts are rigid bodies. They bounce off the ground and off one wall (found once per part with a ray), come to rest flat, and shrink away after about 11 seconds.
- In stopped time a young part starts at 94% of the real clock and slows down with e^(-5t), so the burst opens within half a second and covers the way of 0.19 s of free flight. Then it creeps at 0.8% of the real clock and turns by 2 to 4 degrees per second. The frozen picture stays alive.
- Parts grow with distance, at most 2.6 times at 21 m, so that a wheel stays a few pixels wide across the plaza.
- The cold flash is a spark of 6 to 17 cm that lasts 55 and 80 ms of real time, in stopped time too. The ring of disturbed air runs out to 2.3 m in 0.34 s. Both are small on purpose: nothing may hide the torn clock or the next enemy. The ring also pushes the rain aside.
- Red mist leaves on the far side only and ages on the real clock. On the entry side it hung in front of the clock for seconds in stopped time.
- The Warden's parts are 1.75 times as big. Kinds that come in numbers (smaller wheels, pinions, screws, bearings, hands) fly 2.4 times as many, single ones (great wheel, balance, bezel, bridge) and the spring exactly twice.

## The border of held time

In the live match time stops within 9 m of whoever holds it. `bubbles([{ id, at, floor, open, reach, holds }], dt)` draws that border once a frame for everybody who holds time: a dome, and a ring on the ground with 60 ticks like a watch dial, every fifth one longer. From outside the dome is a clear shell with a bright rim and one clock hand that goes round in 5 s, and the ticks grow with the distance, so people across the street see at once who holds time. From inside it is almost invisible and the ring shows how far the calm reaches. It opens with `open`. When its owner lets go or a hit breaks it, it grows by half its size a second, flashes and fades with `open`. So nothing comes or goes in one frame. One draw call for all of them, none while nobody holds time.

## The wave of the Full Stop

When somebody stops the clock of the whole map, `wave(at, back)` sends a wall of light from them through the town: 190 m in 1.25 s, 16 m high, brightest at the foot, with 60 hands like the border of held time. At the end it comes back in 0.95 s. It swells in and fades out, and it thins within 34 m of the camera, so it never fills the picture in one frame and does not stand in a room like a pane of glass. One draw call while it runs, none otherwise. It runs on real time.

## Stopping and starting the rain

Pressing Q does not stop all drops at once. A front runs outward from the player at 34 m/s. Up to the front the rain falls at full speed, although the clock is already slow: the shader adds the time the clock has lost (`lag`) to each drop until the front reaches it. There the streak stretches, brakes within 70 ms and becomes a clear round drop that shows the scene upside down. When time resumes every drop catches up to the same lag within half a second. That is the push. Then the lag is added to the common clock, so nothing jumps.

A cut into the bullet camera raises `slow` in one frame. In that case there is no front.

## How it works

- Every effect kind is one instanced draw call. Particles are written once into a ring buffer and moved in the vertex shader with closed-form drag and gravity, so they stay smooth at any `dt`. Empty pools are hidden.
- Smoke, fire, dust and the bullet wake use the flipbooks in `public/fx`, made by `tools/fx/smoke.py` and `tools/fx/liquid.py` (numpy, scipy, numba, pillow). `smoke.py` also writes `small*.webp`, which this game does not use. Noise and the decal atlas are generated at load.
- The cover map (512 cells, 1024 when `level.half` is above 90) stores roof height, the height below which the sun is blocked, an indoor flag and wetness. Solids marked `only: 'move'` are ignored.
- Rain is 9,000 drops at full speed. In slow motion three quarters of those remain, joined by 1,100 near drops and up to 2,400 that line the eight nearest bullet tunnels. Streaks are short. Drops are capped at 0.65% of their distance, 2% in slow motion, where the near ones have to read as lenses.
- Trails and wakes are kept thin and short, with no colour fringing in their refraction: 3 to 8 m behind a round, and 0.6 m behind every other round while the bullet camera runs (`hush`). Longer ones lie across the whole picture there. A hostile round in stopped time cools like a tracer: its base glows, the tail is bright for half a metre, dull red after that and out at 1.2 m. The rest of the path is pale vapour with a corkscrew, lit by the scene, silver against the dark sky and warm towards the sun. Only beyond 18 to 30 m a little glow stays along the whole trail, so danger is visible from afar. A glow along the whole length read as a laser beam. Rounds of the player and of allies leave a thinner, plain line without glow, that is how to tell them apart. Smoke and dust clear in roughly 60% of their earlier time. Blood is one small burst, a few drops and one short jet.
- Muzzle flashes are five to seven torn lobes of pale hot gas around a white core, each with its own length, width and tear, from hash values of the shot, so no two look alike. They live 44 to 58 ms, two or three frames. In the bullet camera they are 40% as big. The player's own pistol shot uses the `CANNON` row in `bursts.ts`, sized for the H-50 Maul hand cannon. Smoke comes with every shot. The player's own drifts up and to the right, so the hit stays in view.
- The saw blade is dark steel, the same as in the launcher (`flyers.ts` darkens the shared material to 55%). Its teeth glow near white for about a tenth of a second after a cut (`BITE` in `effects.ts`) and are steel again after that.
- All hot things share one colour ramp, `ember` in `glsl.ts`: dull red, orange, near white. Sparks are streaks as long as their speed times the shutter, tapered at both ends, never thinner than 0.85 and never thicker than 1.8 pixels to each side of the middle.
- Metal reflects the town. `Town` takes a cube map of 256 pixels once, one side per frame, starting 3 frames after the level appears. That is on the title screen, long before a match. Until it is complete an analytic sky stands in, and the change is hidden by a blend.
- Sun light on effects is `sunColor * sun.intensity / PI`. A `sunColor` brighter than 1.25 is taken as already scaled. Emissive effects and the point lights are multiplied by a gain derived from sun and sky brightness, 1 on the stub stage and about 1.3 in the real level.
- Refraction reads a copy of the current render target, taken once per frame with `blitFramebuffer` just before the first refracting draw, and only in slow motion or during a shockwave. Without a single-attachment half float or 8 bit target it falls back to plain shading.
- Decals multiply the scene by up to 2x, so they keep the lighting underneath. They are only placed on solids or the ground and shrink near the edge of a face. Hits on hazards therefore leave no decal.
- Grit close to the eye is drawn by its motion. A crumb in flight is a soft streak that gets fainter the longer it is, a hanging one is a lump with its own outline, lit from the side of the sun. Drawn as a plain capsule it read as sticks of chalk in flight and as white discs in stopped time.
- Chips of stone are one ball cut by eleven planes, with smooth faces and sharp breaks between them. They and the wood splinters share one material with a generated grain as colour and relief, so they need no shader program of their own. An icosahedron with flat faces read as low poly as soon as a chip came within a metre.
- Smoke cards bend along the floor and the wall they came from and are pulled toward the camera in depth. There is no depth-buffer soft fading.
- Only explosion smoke, flashes and trails stay on layer 0 and appear in reflections. The rest is on `UNMIRRORED_LAYER`.
- `rounds` and `update` may be called in either order.

## Pools

6,000 small particles, 420 smoke and 360 explosion puffs, 96 flashes, 16 shockwaves, 48 liquid sheets, 48 smoke curls, 160 decals, 700 chips, 300 splinters, 96 casings, 2,400 glass shards, 48 rounds of which 10 get a detailed wake, 16 to 220 clock parts of each kind, 320 pieces of enamel and 480 of watch glass.

With more than 48 rounds in the air the followed round still gets a track: rounds that ended give theirs back first, then the followed round claims, and if nothing is free it takes the track farthest from the eye.

## Guesses the contract forces

- `Round` has no `own` flag. A team 0 round counts as the player's when its `from` is within 1.5 m of a recent own shot or 1.6 m of the camera. Team 1 is always the enemy.
- Flesh and armor hits inside a 0.6 m column under the camera are taken as hits on the player and skipped.
- While a `hero` round flies, effects act as if `slow` were 1. For about two seconds after it lands, if `slow` stays at 1, rain is thinned so the depth of field does not fill the frame with bokeh.

## Cost

Measured on 2 January 2027 on an M4 Max at 1920x1080 with 4x MSAA, the whole group on and off, in brackets the build from before that day's rework:

- Street with rain 0.5 ms (0.65), stopped time 0.6 ms (0.8), an explosion 1.6 ms (2.2).
- A kill burst in stopped time about 0.4 ms and 13 to 14 more draw calls.
- Loading: about 0.5 s of work beside the other downloads, half of it decoding the flipbooks.

Measured earlier on an NVIDIA L4 at 1280x720 with 4x MSAA, frame about 3.7 ms without effects:

- Rain at full speed or in slow motion: under 0.15 ms, within noise.
- One explosion plus ten impacts in view: about 0.7 to 0.8 ms.
- The four idle point lights are in both numbers.
- Draw calls: 3 to 4 idle, about 20 at most. Triangles: 35,000 to 100,000.
- CPU per frame averages 0.05 ms over the lab shots. Loading takes about 2 s on that machine including shader warmup, 5 s with software rendering. Assets are 1.7 MB.

## Traps

- Never hide the `fx` group as a whole, and never add or remove a light. The four point lights live in it. With another number of lights three compiles every lit material again: 18 programs, 236 ms on an M4 Max and more than a second on a Windows PC. `Town` hides the other children one by one. Check with `renderer.info.programs.length`, it must not grow while the capture runs.
- The stage's depth of field during the bullet camera blurs everything that writes no depth, which includes the wake, droplets, glass and impact dust. Lower `blur` or composite effects after that pass to keep them sharp.
- Decals and dust sit on the collision boxes. Where the visible mesh stands in front of its box, they sink into it. Decals are pulled 4 cm forward in depth to help.
- `asset()` returns a relative URL that breaks under `/lab/`. `rooted()` in `textures.ts` works around it.
- Sample noise on long ribbons with a fixed mip level. Automatic selection gives visible steps between segments.

## Lab

`node tools/bench.ts fx [filter] [WxH]` captures the shots of `src/lab/fx.ts`. Add `&plain` as the query to drop the lab sky and ground dressing.
