# First-person arms and weapons

`loadArms` in `src/view/arms/index.ts` loads `public/arms/` and returns the `Arms` of the contract.

## Files

| File | Role |
| --- | --- |
| `rig.ts` | Places the weapon, its parts and both hands each frame. No materials, so tests run it in Node. |
| `motion.ts`, `recoil.ts`, `kick.ts`, `spring.ts` | Springs for breathing, look sway, strafe lean, walk bob, sprint, crouch, landing, draw, recoil and camera kick. |
| `feel.ts` | Per weapon: hip and sprint pose, eye distance, aimed trim, weight, recoil, action travel, camera kick. |
| `drill.ts`, `drills/*.ts`, `track.ts` | Keyframed bolt cycle and reloads. |
| `grips.ts`, `reach.ts`, `hand/` | Where each hand holds each weapon, and the solver that closes fingers on the real mesh. |
| `look.ts`, `grain.ts`, `contact.ts` | Structured reflections, a fill with a floor, rain wetness, fine object-space surface variation, a brief muzzle glow, and contact shade under the fingers. |
| `model.ts`, `ammo.ts` | Moving parts and hiding the rounds of an empty magazine. Every model now has an `ammo` node, so `ammo.ts` is only a fallback. |

## Models

Metres, muzzle along -z, y up. The origin sits in the grip, with the trigger near (0, -0.02, -0.046). Each file has a `gun` node with the parts `body`, `bolt`, `mag` and, where present, `shroud`, `trigger` and `mag/ammo`. Empty nodes mark `sight`, `front`, `muzzle`, `eject`, `knob`, `pull`, `fore`, `hold` and `foot`.

| Weapon | Size | Triangles | Maps | Moving parts |
| --- | --- | --- | --- | --- |
| `sniper.glb` | 15.7 MB | 56,300 | 4096 rifle, 2048 wrap, 2048 scope | bolt (turns 1.25 rad, slides 90 mm), shroud (slides only), trigger, magazine |
| `carbine.glb` | 5.0 MB | 55,200 | 3072 atlas of nine 1024 sets, 1024 brass, 256 sights | bolt carrier (85 mm), trigger, magazine |
| `pistol.glb` | 4.8 MB | 24,400 | 3072, 512 sights | slide (34 mm, 41 mm when racked), trigger, magazine |
| `arms.glb` | 1.9 MB | 32,600 | 2048 | 37 joints per arm |

- The stock scope of the Poly Haven rifle was 108 mm long with a 13 mm lens. `tools/arms/scope.py` builds a 306 mm scope with two rings seated on the receiver bridges, clear of the lifted bolt.
- The sniper magazine was three loose shells of the body mesh. A plain extension and the loose cartridge were added so it looks whole when drawn.
- The carbine's rear notch was 2 mm deep. A textured notch and a thicker post replace it, 3 mm above the old leaf so the receiver sits lower in the aimed view.
- The carbine's source maps are 1024 per part and nearly flat. `tools/arms/surface.py` bakes object positions into the atlas, and `carbine.py` paints brushed blued steel and walnut grain along the length of the stock. Broad worn patches of the source are damped so only edges stay bright.
- The pistol is built from the 4K Poly Haven source. It keeps the scale and the 12 percent longer grip that Drowned Shift gave it, so the hands and the reload path still fit. Slide serrations, a ribbed rear face, grip chequering and the invented name are cut into the maps in object space. The old tangent sight is replaced by a square notch and post with three dots.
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
- At `aim` 1 the sight line lies exactly on the view axis. Sway, bob and breathing fade out, and only recoil and a trace of roll remain. The viewmodel field of view is 52 degrees and widens to 110 percent for the carbine and narrows to 94 percent for the pistol when aimed.
- `trim` in `feel.ts` scales the carbine about its sight line while aimed (84 percent across, 78 percent along). The stock reaches 0.47 m behind the rear sight, so moving the gun further out would bring the butt into view. Each grip point follows the scaled matrix while the hands keep their size.
- The sniper hides whenever `aim` > 0.85. The game drops out of the scope between 12 and 85 percent of the bolt cycle so the action is seen.
- `kick` is a short extra jolt on top of the climb the simulation already applies: 0.022 rad sniper, 0.005 carbine, 0.01 pistol.
- `weight` slows the sway, sprint and settling springs of heavier guns. Recoil pushes back more and climbs less than before, with more damping. Finishing a draw, a reload or leaving aim gives the weapon a small settling nod.
- Walk bob uses the camera's cadence of 1.9 rad per metre. Landing strength and strafe lean come from the camera's own movement.
- Every reload ends by working the bolt or charging. The pistol's slide locks open at `ammo` 0.
- `hidden` and the scoped state set `root.visible` to false.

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

The light was tuned in the real game, where `world.ambient` is near 0.3 outdoors and 0.07 in a dim room.

## Checks

`node tools/bench.ts arms [filter] 960x540` captures hip, aim, fire, sprint, cycle, reload, 21:9 and 4:3, shade and close side views into `shots/arms/`. After `npm run build`, `node tools/arms/capture.ts shots/held [names]` captures held poses in the real game in sun, against the sun and in a dim room.

- `test/arms-rig.test.ts` checks 513 poses (three weapons, three aspect ratios, aim, sprint, draw, reload and cycle) for visible sleeve ends. The sleeve is extended about 0.67 m past the elbow for this.
- Wrists drift 0.000 mm against the weapon over 90 frames of sway and recoil, since hands are placed directly in weapon space. For the carbine the rest position is taken again once the aimed trim applies.
- The front and rear sights of the shipped carbine and pistol project to screen centre when aimed, and a test pins the drill timings.
- All five fingers of every carrying grip touch the mesh, pressed 0.3 to 0.4 mm in, except the pistol's support thumb, which lies 1.3 mm off. On the bolt knob the ring and little fingers stay curled off it by design. The index finger sits 8 mm off the carbine's charging handle and the little finger 6 mm off the sniper's magazine.

## Traps

- With Vite's `base: './'` a page under `lab/` would fetch `lab/arms/...`. `rooted` in `index.ts` steps up one folder there.
- The `foreend` grip holds the thumb upright, which covers the sights on these tall fore-ends. `break_open` lays it along the side.
- The fitter curls a thumb until it touches, which hooked the pistol's support thumb upright. `thumb` on a grip straightens it and points it at a spot in weapon space.
- Gun poses in the drills are absolute camera-space poses. A mark with only a time means the hip pose.
