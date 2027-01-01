# Soldiers

`loadSoldiers` in `src/view/soldiers/index.ts` draws every soldier and plays its animation.

## Files

| File | Role |
| --- | --- |
| `index.ts` | Loading, spawning and removing soldiers, copying poses to Three.js bones. |
| `looks.ts` | Bodies, per-team materials, contact shadow. |
| `animator.ts` | One soldier's state: facing, aim, reload, death, joints and muzzle. No rendering, so tests run it in Node. |
| `gait.ts` | Locomotion blend, lower body facing, turning in place. |
| `motion.ts` | Reads `motion.bin`, samples and mixes poses. |
| `rig.ts`, `skeleton.ts` | Forward kinematics and two-bone IK on the shared skeleton. |
| `hold.ts`, `drop.ts` | Where the gun sits, both hands on it, and the gun falling on death. |
| `react.ts` | Hit flinches and the choice of death. |
| `feet.ts` | Holds feet still while standing and keeps soles above the floor. |
| `ease.ts`, `measure.ts` | Smoothing helpers. Foot slip measurement shared by the lab and the tests. |

## Bodies

Every body shares one skeleton of 52 bones with Mixamo names: 22 body bones and 30 finger bones. All bones rest with identity rotation in a T-pose facing +z, so the same local rotations play on every body. The animator turns the body half a turn to face -z at yaw 0.

| Body | Height | Triangles | Draw calls | Maps |
| --- | --- | --- | --- | --- |
| rifleman | 1.82 m | 19,262 | 3 (body, lenses, bands) | 3072 x 2048 atlas of six 1024 sets: base, normal, occlusion/roughness/metal |
| marksman | 1.82 m | 11,927 | 4 (adds the cape) | same, plus a 2048 x 1024 cape sheet |
| warden | 2.2 m | 20,907 | 4 (body, visor, tanks, coolant) | same, plus 1024 tank maps |

Team 1 swaps in `<kind>1.webp`. Team 0 wears pale cyan arm bands, team 1 has amber lenses. The warden is always dressed as a custodian, carries its gun 25 percent larger, chooses gaits as if moving at 60 percent speed and flinches a third as much.

`tools/soldiers/body.py` reads the source GLBs directly with NumPy. Blender's importer breaks both sanyaork rigs: the OZK suit keeps wrists and feet under separate IK roots, and the heavy rig has non-uniform scale in its bind matrices and 3,358 unweighted armour vertices.

## Weapons

`public/soldiers/guns.glb` holds `carbine` and `sniper` (6,000 triangles each, reduced from the first-person models) and `pistol` and `heavy` (3,900 each). Each node's extras give `muzzle`, `sight`, `fore`, `mag`, `lo` and `hi`.

The gun leads and both arms follow with two-bone IK. Clips carry a gun transform relative to the chest. When aiming, the gun is turned exactly onto (yaw, pitch) and pulled in if a hand could not reach. Half of the wrist twist goes to the forearm. The pistol is placed procedurally in front of the chest, with its own two-handed grip. The heavy gun rides a little lower.

## Motion

`motion.bin`: `SFM1`, a uint32 header length, JSON, then three sections one after another, each holding every frame in turn: 6 float32 per frame (hips, gun position), then 23 x 4 int16 per frame (local rotations and gun rotation), then 3 int16 per frame (left and right foot contact, left hand hold). Keys are interpolated with Catmull-Rom splines, so slow motion stays smooth.

`private/soldiers/motion.bin` (set A, Mixamo) is used when `hasLocal()` and the file exists. Otherwise `public/soldiers/motion.bin` (set B). Both have the same 47 clips:

- `idle`, `idle_aim`, `crouch_idle`, `crouch_aim`
- `walk_*`, `run_*`, `crouch_*` for `f fl l bl b br r fr`, and `sprint_f`
- `turn_l`, `turn_r`, `reload`, `reload_crouch`
- `hit_f`, `hit_b`, `hit_l`, `hit_r` (additive)
- `die_front`, `die_front2`, `die_back`, `die_left`, `die_right`, `die_head`, `die_head_back`, `die_crouch`, `die_run`, `die_blast`

Names of hits and deaths say where the shot came from.

### Behaviour

- Cycles are 32 frames with the left foot landing at phase 0.05. Playback rate is ground speed over the blended stride length.
- The lower body picks the clip direction nearest a partial turn toward travel and then faces so that travel lies exactly on that clip. This avoids the sliding of half-blended directions. Walk and run switch with hysteresis.
- The spine spreads the remaining yaw and most of the pitch over three bones. Standing soldiers turn in place past 0.8 rad.
- Feet are pinned in world space only while standing. While moving, only floor clearance is enforced.
- While aiming on the move, the aimed upper body is laid over the cycle and keeps part of the cycle's spine motion.
- `fire` kicks the gun back and up. `hit` layers a directional additive clip and a short spring push that depend on the body part.
- `reload` lays the reload's upper body over whatever the legs do. The left hand leaves the fore-end where the clip says so.
- `die` blends from the current pose over 0.16 s and lets the gun fall. Corpses are kept on the floor using surface probes stored in each body. The floor is assumed flat at the height of `pos`. When a wall or a drop lies in the way, another death or a turn of up to 63 degrees is tried, and failing that the travel is shortened. For the bullet camera (`brisk`) slow deaths skip up to 0.6 s of their lead-in and play up to 1.5 times faster.
- Everything advances on `frame.dt`.

## Measurements

Stride speed in m/s and cycle length in seconds, measured on the 1.82 m body. Set A's eight directions share one speed and length. Set B's diagonals share those of the cycle they were turned from.

| Gait | Set A | Set B `f` | Set B `b` | Set B `l` | Set B `r` |
| --- | --- | --- | --- | --- | --- |
| `walk` | 1.82 m/s, 1.00 s | 1.70 m/s, 0.97 s | 1.50 m/s, 0.87 s | 1.87 m/s, 0.87 s | 1.74 m/s, 0.90 s |
| `run` | 4.55 m/s, 0.50 s | 3.15 m/s, 0.73 s | 2.76 m/s, 0.53 s | 3.57 m/s, 0.67 s | 2.81 m/s, 0.77 s |
| `crouch` | 1.93 m/s, 1.00 s | 0.97 m/s, 1.17 s | 0.97 m/s, 1.17 s | 0.79 m/s, 1.40 s | 0.84 m/s, 1.30 s |
| `sprint` | 6.82 m/s, 0.50 s | 3.96 m/s, 0.77 s | | | |

Slip of the ball of each planted foot, measured in the runtime at 60 fps over 3 s of steady travel, with no foot pinning. Cells give mean slip in mm/s, 95th percentile in mm/s and the largest drift within one stance in mm. In set A's side walks, slip in mid stance is about 5 mm/s and the peaks come from heel strike and toe-off at the edges of the contact window.

| Case | Set A | Set B |
| --- | --- | --- |
| rifleman walk 1.6 m/s | 16 / 83 / 5 | 33 / 111 / 21 |
| rifleman walk 1.6 m/s, 23 degrees off | 16 / 84 / 5 | 33 / 111 / 21 |
| rifleman walk left 1.6 m/s | 53 / 406 / 22 | 39 / 199 / 17 |
| rifleman walk back 1.6 m/s | 22 / 110 / 5 | 7 / 38 / 1 |
| rifleman strafe left 2.5 m/s | 71 / 593 / 30 | 8 / 29 / 1 |
| rifleman strafe right 2.5 m/s | 12 / 71 / 2 | 13 / 58 / 3 |
| rifleman run 4.2 m/s | 25 / 127 / 2 | 12 / 67 / 1 |
| rifleman run back 4.2 m/s | 6 / 21 / 0 | 12 / 60 / 2 |
| rifleman sprint 5.8 m/s | 29 / 83 / 2 | 27 / 97 / 7 |
| rifleman crouch 1.4 m/s | 15 / 102 / 5 | 5 / 30 / 1 |
| rifleman crouch left 1.4 m/s | 6 / 19 / 2 | 9 / 38 / 3 |
| warden walk 0.96 m/s | 30 / 125 / 23 | 29 / 82 / 28 |
| warden strafe left 1.5 m/s | 74 / 422 / 45 | 41 / 123 / 23 |
| warden run 2.5 m/s | 95 / 296 / 24 | 71 / 204 / 23 |

In these cases both hands reached their grips (0 mm short) and soles went at most 5 mm below the floor. Corpses rest with the hips 0.13 to 0.26 m above the floor in set A and 0.13 to 0.23 m in set B.

File sizes: `public/soldiers/guns.glb` 5.12 MB, `public/soldiers/marksman.glb` 3.73 MB, `public/soldiers/marksman1.webp` 0.47 MB, `public/soldiers/motion.bin` 0.43 MB, `public/soldiers/rifleman.glb` 3.32 MB, `public/soldiers/rifleman1.webp` 0.50 MB, `public/soldiers/warden.glb` 4.22 MB, `private/soldiers/motion.bin` 0.43 MB. `public/soldiers` totals 17.8 MB.

## Rebuilding

```bash
bash tools/bpy-setup.sh
bash tools/soldiers/build.sh bodies guns
bash tools/soldiers/build.sh motion
bash tools/soldiers/build.sh private
```

Downloads go to `$SOLDIERS_CACHE` (default `/tmp/soldiers-cache`). `guns` reads `public/arms/carbine.glb` and `sniper.glb`, or the folder in `$ARMS_DIR`.

`motion` needs `UAL1_Standard_RM.glb` and `UAL2_Standard_RM.glb` in `$SOLDIERS_CACHE/src` and the Kimodo takes named in `set_b.py` in `$SOLDIERS_CACHE/open/kimodo`, with `prompts.json` mapping each take to its prompt. The raw takes are not shipped; their prompts and seeds are in the header of `motion.bin`. `private` needs the Mixamo FBX files named in `set_a.py` in `$SOLDIERS_CACHE/fbx`: the Pro Rifle pack as `mx <name>.fbx`, the `mx4` takes and `rifle-hit-to-back.fbx`. Keep that cache outside the repository.

`tools/soldiers/rest.json` is the reference skeleton written by `bodies.py`. Rebuild both motion sets if it changes.

## Checks

`node tools/bench.ts soldiers [filter] 1280x720 ['&set=b']` captures lineups, grips, gait strips, aim, turns, reloads, hits and every death. The `measure` shot reports foot slip. `test/soldiers.test.ts` covers clip coverage, slip, aim and grip, joints, jumps between frames and deaths.

## Known gaps

- Set B has real cycles for four directions only. Diagonals are the forward or backward cycle turned 45 degrees and are marked `derived`; the runtime steers onto the four real ones, so the chest can twist up to 66 degrees against the hips.
- Set B's upper body on the move is one rifle pose with part of the cycle's spine motion. Its run (about 3 m/s), sprint (4 m/s) and crouch (about 0.9 m/s) cycles are slower than gameplay speeds and play 1.2 to 1.8 times faster.
- Set B's backward crouch is the forward cycle reversed, its running death is a standing fall with added travel, its crouched death is the tail of a standing fall, and its side and back hits are bent copies. Its reload borrows only timing and reach from the Mesh2Motion take. Its blast death is a short, stylised knockback.
- Set A's left side walk slips most at toe-off. Its left death mirrors the right one.
- Set A's Mixamo cycles are deeply crouched. Hips were raised and lean reduced, but knees stay bent about 45 degrees in stance. Its run cycle is 0.5 s long.
- No start, stop or pivot clips, no ragdoll, no foot placement on stairs, no LOD. Dropped guns ignore walls, and a shortened fall slides the feet.
- Fingers hold one fixed grip per gun. Reloads do not move the magazine. The pistol has no clips of its own and reuses the rifle reload.
- The warden's legs differ in proportion from the reference skeleton, so its feet drift 2 to 4 cm per stance.
- The marksman is under 15k triangles.
