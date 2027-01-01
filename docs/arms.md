# First-person arms and weapons

`loadArms` in `src/view/arms/index.ts` loads `public/arms/` and returns the `Arms` of the contract.

## Files

| File | Role |
| --- | --- |
| `rig.ts` | Places the weapon, its parts and both hands each frame. No materials, so tests run it in Node. |
| `motion.ts`, `recoil.ts`, `kick.ts`, `spring.ts` | Springs for breathing, look sway, strafe lean, walk bob, sprint, crouch, landing, draw, recoil and camera kick, and the shaped muzzle flip of the pistol. |
| `feel.ts` | Per weapon: hip and sprint pose, eye distance, aimed trim, weight, recoil, action travel, camera kick. |
| `drill.ts`, `drills/*.ts`, `track.ts` | Keyframed bolt cycle and reloads. |
| `grips.ts`, `reach.ts`, `hand/` | Where each hand holds each weapon, and the solver that closes fingers on the real mesh. |
| `look.ts`, `grain.ts`, `contact.ts` | Structured reflections, a fill with a floor, rain wetness, fine object-space surface variation, a brief muzzle glow, and contact shade under the fingers. |
| `model.ts`, `ammo.ts` | Moving parts and hiding the rounds of an empty magazine. Every model now has an `ammo` node, so `ammo.ts` is only a fallback. |

## Models

Metres, muzzle along -z, y up. The origin sits in the grip, with the trigger near (0, -0.02, -0.046). Each file has a `gun` node with the parts `body`, `bolt`, `mag` and, where present, `shroud`, `trigger` and `mag/ammo`. Empty nodes mark `sight`, `front`, `muzzle`, `eject`, `knob`, `pull`, `fore`, `hold` and `foot`.

| Weapon | Size | Triangles | Maps | Moving parts |
| --- | --- | --- | --- | --- |
| `sniper.glb` | 8.9 MB | 74,500 | 4096 rifle, 2048 chassis, 2048 scope | bolt (turns 1.25 rad, slides 90 mm), shroud (slides only), trigger, magazine |
| `carbine.glb` | 5.6 MB | 58,000 | 3072 atlas of nine 1024 sets, 1024 brass, 1024 fittings, 256 sights | bolt carrier (85 mm), trigger, magazine |
| `pistol.glb` | 3.5 MB | 20,300 | two 2048 sets (slide, frame), 1024 magazine, 512 brass, 512 sights | slide (42 mm, 51 mm when racked), trigger, magazine |
| `arms.glb` | 1.9 MB | 32,600 | 2048 | 37 joints per arm |

- The stock scope of the Poly Haven rifle was 108 mm long with a 13 mm lens. `tools/arms/scope.py` builds a 306 mm scope with two rings seated on the receiver bridges, clear of the lifted bolt.
- The sniper magazine was three loose shells of the body mesh. A plain extension and the loose cartridge were added so it looks whole when drawn.
- The carbine's rear notch was 2 mm deep. A textured notch and a thicker post replace it, 3 mm above the old leaf so the receiver sits lower in the aimed view.
- The sniper was a wooden Mosin-style rifle. `tools/arms/sniper.py` drops the 0.54 m of wooden fore-end and 14 mm barrel ahead of the hand, drops the cloth wrap, widens the stock 15 percent and repaints every wooden texel as matte olive composite with a chequered rubber band on the wrist. `tools/arms/chassis.py` adds a faceted chassis around the receiver and fore-end, an open vented handguard, a 26 mm fluted barrel, a three-port muzzle brake 43 mm wide, top and side rails, a folded bipod, a cheek riser on two posts and a thick recoil pad. The chassis stays below the receiver and inside the bolt handle, and the riser starts 34 mm behind the fully drawn bolt.
- `tools/arms/gear.py` holds the shared atlas and the bevelled boxes, tubes, rails and hulls used for added parts.
- The carbine's source maps are 1024 per part and nearly flat. `tools/arms/surface.py` bakes object positions into the atlas, and `carbine.py` paints brushed blued steel with plum and blue shifts and dark oiled walnut grain along the length of the stock. Broad worn patches of the source are damped, and convex creases of the mesh are drawn into the atlas as edge wear. A model stamp, a dovetail side rail, a ported muzzle brake, a recoil pad and a sling loop are added. The brake takes the place of the source model's slant brake, which is dropped from the barrel. The whole rifle is 14 percent wider.
- The pistol, the H-50 Maul, is a CC BY hand cannon from Objaverse. It is 303 mm long with a 41 by 43 mm slide, against 233 mm and 27 by 28 mm for the service pistol it replaced. Relative to its source model it is built at 106 percent of real size, with the slide and barrel 16 percent wider and the barrel 8 percent longer, while the grip is kept near real size (5 percent narrower, 7 percent shallower) so the hands still close around it. The backstrap sits where the old one did. The barrel stays on the frame and the slide runs back along it, as on the real gun. Maker marks, the serial and the grip medallions are painted out and the invented name is engraved in object space. The 1024 source maps are refinished at 2048 as brushed stainless with gunmetal controls and black rubber. The rear sight is the model's own, blackened, and a ramped front post with an orange dot replaces the sloped one.
- The scope has a ribbed rubber eyecup, a knurled focus ring with a scale, three knurled turrets with numbered skirts, turned grooves, a brass band, split ring mounts and a coated lens.
- The star on the sniper's cocking piece was painted out.

## Rebuilding

```bash
bash tools/bpy-setup.sh
bash tools/arms/build.sh            # or name parts: sniper carbine pistol suit
node tools/arms/bake.ts             # only refit the grips
```

Sources download into `/tmp/arms-cache`. `ARMS_LOOK=1` writes layout plots to `work/look/`.

Fitting all twelve grips takes about 1.5 s, so `tools/arms/bake.ts` stores them in `public/arms/grips.json`. Each entry carries the grip it was fitted for. A changed entry in `grips.ts` is refitted at load, but a changed mesh is not noticed, so rerun the bake after rebuilding a model.

## Behaviour the game relies on

- Everything advances on `frame.dt`. Reload, cycle and draw are read straight from their 0..1 values.
- `turnX` is the yaw delta and `turnY` the pitch delta, in the contract's convention.
- At `aim` 1 the sight line lies exactly on the view axis. Sway, bob and breathing fade out, and only recoil and a trace of roll remain. The viewmodel field of view is 46 degrees and widens to 104 percent for the carbine when aimed.
- `trim` in `feel.ts` can scale a weapon about its sight line while aimed. Every weapon now keeps full size. Each grip point follows the scaled matrix while the hands keep their size.
- The sniper hides whenever `aim` > 0.85. The game drops out of the scope between 12 and 85 percent of the bolt cycle so the action is seen.
- `kick` is a short extra jolt on top of the climb the simulation already applies: 0.022 rad sniper, 0.005 carbine, 0.03 pistol.
- `flip` in the pistol's recoil is a shaped curve on top of the springs. The muzzle rises in 55 ms, hangs, and is driven back down over 190 ms with a 6 percent overshoot. Measured at the hip it peaks at 0.40 rad (23 degrees, was 0.19) and 76 mm back, with 0.026 rad of camera kick, and is within 0.02 rad of rest when the next shot is due at 0.26 s. Follow-up shots keep full strength.
- `weight` slows the sway, sprint and settling springs of heavier guns. Recoil pushes back more and climbs less than before, with more damping. Finishing a draw, a reload or leaving aim gives the weapon a small settling nod.
- Walk bob uses the camera's cadence of 1.9 rad per metre. Landing strength and strafe lean come from the camera's own movement.
- Every reload ends by working the bolt or charging. The pistol's slide locks open at `ammo` 0.
- `hidden` and the scoped state set `root.visible` to false.

### Size on screen

The guns looked skinny for four reasons. The 52 degree viewmodel field of view (82 degrees across) and grips held 0.44 to 0.47 m from the eye made them small and stretched them in depth. They sat low, so the eye looked down on their tops and the lower receiver fell out of frame. The meshes kept true, slender proportions: a 27 mm pistol slide, a 35 mm carbine receiver, a 14 mm sniper barrel. And aiming the carbine shrank it to 84 percent across and 78 percent along while widening the view to 57 degrees, which together took a quarter off its width.

Now the view is 46 degrees, grips sit 4 to 5 cm closer and higher in frame, the guns are canted further and the pistol and sniper turned a little more inward, meshes are wider and nothing shrinks when aimed. `node tools/arms/measure.ts` reports the share of a 16:9 frame each weapon covers without hands.

| Weapon | Hip before | Hip after | Aimed before | Aimed after | Side angle |
| --- | --- | --- | --- | --- | --- |
| sniper | 5.6% | 9.0% | 8.7% | 11.0% | 29 to 31 deg |
| carbine | 5.1% | 6.6% | 4.3% | 6.1% | 26 deg, more cant |
| pistol | 2.2% | 5.2% | 1.5% | 2.5% | 21 to 25 deg |

### Timing

Shares of the 0..1 progress. The audio timings in `src/audio/mix.ts` were copied from these, so change both together.

| Drill | Events |
| --- | --- |
| sniper cycle (1.05 s) | hand leaves at 0.07, lift 0.30, back 0.46, forward 0.64, lock 0.75 |
| sniper reload (2.6 s) | magazine out 0.16, seated 0.525, bolt cycle from 0.6 to 1.0 |
| carbine reload (2.1 s) | magazine out 0.16, seated 0.57, charge back 0.81, home 0.85 |
| pistol reload (1.5 s) | magazine out 0.2, seated 0.52, rack back 0.75, home 0.8 |

## Lighting

Meshes are on `ARMS_LAYER`. `world.light(root)` runs once, then `castShadow` is cleared and `receiveShadow` set. The shader additions are chained after `world.light()` and sit before `#include <lights_physical_fragment>` and `#include <lights_fragment_end>`, so the world's probe patch still applies.

The world replaces reflections with flat ambient light indoors and in dim places, which made metal look like grey plastic. `look.ts` builds a world-aligned surround from `world.ambient`: a bright sky, a darker ground, a broken band at the horizon, lamps overhead indoors and a glow toward the sun. Outdoors it is mixed with the real environment. Four soft view-space strips keep edges readable. Ambient light has a floor of 0.11 and direct highlights are compressed. Rain lowers roughness, darkens wood a little and adds sparse beads on upward faces. Indoors the wetness eases down to 40 percent. The stage must not rebuild the shadow map during the arms pass, or world casters drop out of it.

The bright stainless of the pistol takes 85 percent of the reflection strength. The light was tuned in the real game, where `world.ambient` is near 0.3 outdoors and 0.07 in a dim room.

## Checks

`node tools/bench.ts arms [filter] 960x540` captures hip, aim, fire, sprint, cycle, reload, 21:9 and 4:3, shade, close side views and bare views without hands into `shots/arms/`. After `npm run build`, `node tools/arms/capture.ts shots/held [names]` captures held poses in the real game in sun, against the sun and in a dim room.

- `test/arms-rig.test.ts` checks 513 poses (three weapons, three aspect ratios, aim, sprint, draw, reload and cycle) for visible sleeve ends. The sleeve is extended about 0.67 m past the elbow for this.
- Wrists drift 0.000 mm against the weapon over 90 frames of sway and recoil, since hands are placed directly in weapon space.
- The front and rear sights of the shipped carbine and pistol project to screen centre when aimed, and a test pins the drill timings. Another checks that the pistol's flip and kick recover within 0.26 s over three shots.
- All five fingers of every carrying grip touch the mesh, pressed 0 to 0.3 mm in. On the bolt knob the ring and little fingers stay curled off it by design. The index finger sits 8 mm off the carbine's charging handle and 23 mm off the pistol's magazine, as before.

## Traps

- With Vite's `base: './'` a page under `lab/` would fetch `lab/arms/...`. `rooted` in `index.ts` steps up one folder there.
- The `foreend` grip holds the thumb upright, which covers the sights on these tall fore-ends. `break_open` lays it along the side.
- The fitter curls a thumb until it touches, which hooked the pistol's support thumb upright. `thumb` on a grip straightens it and points it at a spot in weapon space.
- Gun poses in the drills are absolute camera-space poses. A mark with only a time means the hip pose.
