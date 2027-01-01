# First-person arms and weapons

`loadArms` in `src/view/arms/index.ts` loads `public/arms/` and returns the `Arms` of the contract.

## Files

| File | Role |
| --- | --- |
| `rig.ts` | Places the weapon, its parts and both hands each frame. No materials, so tests run it in Node. |
| `motion.ts`, `recoil.ts`, `kick.ts`, `spring.ts` | Springs for breathing, look sway, strafe lean, walk bob, sprint, crouch, landing, draw, recoil and camera kick. |
| `feel.ts` | Per weapon: hip and sprint pose, eye distance, recoil, action travel, camera kick. |
| `drill.ts`, `drills/*.ts`, `track.ts` | Keyframed bolt cycle and reloads. |
| `grips.ts`, `reach.ts`, `hand/` | Where each hand holds each weapon, and the solver that closes fingers on the real mesh. |
| `look.ts`, `grain.ts`, `contact.ts` | Fine surface grain, a soft fill and highlight scaled by `world.ambient`, a brief muzzle glow, and contact shade under the fingers. |
| `model.ts`, `ammo.ts` | Moving parts and hiding the top rounds of an empty magazine. |

## Models

Metres, muzzle along -z, y up. The origin sits in the grip, with the trigger near (0, -0.02, -0.046). Each file has a `gun` node with the parts `body`, `bolt`, `mag` and, where present, `shroud`, `trigger` and `mag/ammo`. Empty nodes mark `sight`, `front`, `muzzle`, `eject`, `knob`, `pull`, `fore`, `hold` and `foot`.

| Weapon | Size | Triangles | Maps | Moving parts |
| --- | --- | --- | --- | --- |
| `sniper.glb` | 15.0 MB | 44,000 | 4096 rifle, 2048 wrap, 2048 scope | bolt (turns 1.25 rad, slides 90 mm), shroud (slides only), trigger, magazine |
| `carbine.glb` | 6.4 MB | 55,200 | 3072 atlas of nine 1024 sets, 1024 brass | bolt carrier (85 mm), trigger, magazine |
| `pistol.glb` | 1.7 MB | 23,700 | 2048 | slide (34 mm, 41 mm when racked), magazine |
| `arms.glb` | 1.9 MB | 32,600 | 2048 | 37 joints per arm |

- The stock scope of the Poly Haven rifle was 108 mm long with a 13 mm lens. `tools/arms/scope.py` builds a 306 mm scope with two rings seated on the receiver bridges, clear of the lifted bolt.
- The sniper magazine was three loose shells of the body mesh. A plain extension and the loose cartridge were added so it looks whole when drawn.
- The carbine's rear notch was 2 mm deep. A matte black notch and a thicker post replace it, and that is the only material without maps.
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
- At `aim` 1 the sight line lies exactly on the view axis. Sway, bob and breathing fade out, and only recoil and a trace of roll remain. The viewmodel field of view is 52 degrees and widens to 108 percent for the carbine, so its receiver hides less of the target, and narrows to 92 percent for the pistol when aimed.
- The sniper hides whenever `aim` > 0.85. The game drops out of the scope between 12 and 85 percent of the bolt cycle so the action is seen.
- `kick` is a short extra jolt on top of the climb the simulation already applies: 0.022 rad sniper, 0.005 carbine, 0.01 pistol.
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

Meshes are on `ARMS_LAYER`. `world.light(root)` runs once, then `castShadow` is cleared and `receiveShadow` set. The shader additions sit before `#include <lights_fragment_end>` and keep the other includes, so the world's probe patch still applies. The stage must not rebuild the shadow map during the arms pass, or world casters drop out of it.

The fill was tuned for `world.ambient` near 0.3 outdoors and 0.07 in a dim room, which is what the baked world returns. A trial run with the real world and stage compiled cleanly, and the weapons darkened indoors.

## Checks

`node tools/bench.ts arms [filter] 960x540` captures hip, aim, fire, sprint, cycle, reload, 21:9 and 4:3, shade and close side views into `shots/arms/`.

- `test/arms-rig.test.ts` checks 513 poses (three weapons, three aspect ratios, aim, sprint, draw, reload and cycle) for visible sleeve ends. The sleeve is extended about 0.67 m past the elbow for this.
- Wrists drift 0.000 mm against the weapon over 90 frames of sway and recoil, since hands are placed directly in weapon space.
- All five fingers of every carrying grip touch the mesh, pressed 0.3 to 0.4 mm in. On the bolt knob the ring and little fingers stay curled off it by design. The index finger sits 8 mm off the carbine's charging handle and the little finger 6 mm off the sniper's magazine.

## Traps

- With Vite's `base: './'` a page under `lab/` would fetch `lab/arms/...`. `rooted` in `index.ts` steps up one folder there.
- The `foreend` grip holds the thumb upright, which covers the sights on these tall fore-ends. `break_open` lays it along the side.
- Gun poses in the drills are absolute camera-space poses. A mark with only a time means the hip pose.
