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
| `look.ts`, `room.ts`, `grain.ts`, `contact.ts` | Photographic reflections, a fill with a floor, rain film and beads, fine object-space surface variation, a brief muzzle glow, and contact shade under the fingers. |
| `chrono.ts` | The wrist chronometer: second hand, balance wheel, the arc of marks that shows the stopped time left, and its light on sleeve and glove. |
| `outfit.ts` | The sleeve and glove of the chosen character: loads them, puts them on every pair of hands, frees the old ones. |
| `optics.ts`, `glass.ts` | The sights a player can put on a gun: which one hangs where, the line the eye takes through it, and the one shader for every glass. |
| `model.ts`, `ammo.ts` | Moving parts and hiding the rounds of an empty magazine. Every model now has an `ammo` node, so `ammo.ts` is only a fallback. |

## Models

Metres, muzzle along -z, y up. The origin sits in the grip, with the trigger near (0, -0.02, -0.046). Each file has a `gun` node with the parts `body`, `bolt`, `mag` and, where present, `shroud`, `trigger` and `mag/ammo`. Empty nodes mark `sight`, `front`, `muzzle`, `eject`, `knob`, `pull`, `fore`, `hold` and `foot`.

| Weapon | Size | Triangles | Maps | Moving parts |
| --- | --- | --- | --- | --- |
| `sniper.glb` | 9.3 MB | 74,300 | 4096 rifle, 2048 chassis, 2048 scope | bolt (turns 1.25 rad, slides 90 mm), shroud (slides only), trigger, magazine |
| `carbine.glb` | 5.1 MB | 58,000 | 3072 atlas of nine 1024 sets, 1024 brass, 1024 fittings, 256 sights | bolt carrier (85 mm), trigger, magazine |
| `repeater.glb` | 3.2 MB | 33,900 | 3072 atlas | bolt (66 mm), trigger, magazine, the two flip-up sights `leaf` and `post` |
| `pistol.glb` | 3.1 MB | 20,300 | two 2048 sets (slide, frame), 1024 magazine, 512 brass, 512 sights | slide (42 mm, 51 mm when racked), trigger, magazine |
| `arms.glb` | 3.5 MB | 63,500 | 2048 glove and sleeve, 1024 chronometer | 37 joints per arm, `chrono_second`, `chrono_balance` |

- The stock scope of the Poly Haven rifle was 108 mm long with a 13 mm lens. `tools/arms/scope.py` builds a 306 mm scope with two rings seated on the receiver bridges, clear of the lifted bolt.
- The sniper magazine was three loose shells of the body mesh. A plain extension and the loose cartridge were added so it looks whole when drawn.
- The carbine's rear notch was 2 mm deep. A textured notch and a thicker post replace it, 3 mm above the old leaf so the receiver sits lower in the aimed view.
- The sniper was a wooden Mosin-style rifle. `tools/arms/sniper.py` drops the 0.54 m of wooden fore-end and 14 mm barrel ahead of the hand, drops the cloth wrap and widens the stock 15 percent. The scanned walnut stays: it is darkened, varnished and chequered where the hand holds it. Steel is blued with soft wear along the creases and dust in the corners. `tools/arms/chassis.py` adds a faceted chassis around the receiver and fore-end, an open vented handguard, a 26 mm fluted barrel, a three-port muzzle brake 43 mm wide, top and side rails, a folded bipod, a cheek riser on two posts and a thick recoil pad. The chassis and the scope are black enamel worn through to brass along their edges, and the left flank carries a riveted brass plate with the rifle's name. The chassis stays below the receiver and inside the bolt handle, and the riser starts 34 mm behind the fully drawn bolt.
- The second rifle, the C-16 Metronome (`repeater`), is modelled and painted from code in `tools/arms/repeater.py`, with no outside model. It follows the real M4: 840 mm long with the stock one notch out, a 370 mm barrel, a flat receiver with a rail. Its mark `seat` lies on that rail. `forge.py` has the shapes (plates with holes and round edges, turned parts, lofts, rails), lays them out on one picture and measures edges and hollows on the finished mesh. `finish.py` paints them.
- `repeater.glb` is not part of the start. `arms.bring(id)` fetches it with its full-size pictures when somebody picks it, and the Tessel stays in the hands until it is there.
- `tools/arms/gear.py` holds the shared atlas and the bevelled boxes, tubes, rails and hulls used for added parts.
- The carbine's source maps are 1024 per part and nearly flat. `tools/arms/surface.py` bakes object positions into the atlas, and `carbine.py` paints brushed blued steel and dark oiled walnut grain along the length of the stock. The steel is close to neutral on purpose: under the storm the sky adds the blue by itself, and a blue base on top of it read as blue paint. Broad worn patches of the source are damped, and convex creases of the mesh are drawn into the atlas as edge wear. A model stamp, a dovetail side rail, a ported muzzle brake, a recoil pad and a sling loop are added. The brake takes the place of the source model's slant brake, which is dropped from the barrel. The whole rifle is 14 percent wider.
- The pistol, the H-50 Maul, is a CC BY hand cannon from Objaverse. It is 303 mm long with a 41 by 43 mm slide, against 233 mm and 27 by 28 mm for the service pistol it replaced. Relative to its source model it is built at 106 percent of real size, with the slide and barrel 16 percent wider and the barrel 8 percent longer, while the grip is kept near real size (5 percent narrower, 7 percent shallower) so the hands still close around it. The backstrap sits where the old one did. The barrel stays on the frame and the slide runs back along it, as on the real gun. Maker marks, the serial and the grip medallions are painted out and the invented name is engraved in object space. The 1024 source maps are refinished at 2048 as dark brushed steel with bright worn edges, deep engraving, gunmetal controls and black rubber. The rear sight is the model's own, blackened, and a ramped front post with an orange dot replaces the sloped one.
- The scope has a ribbed rubber eyecup, a knurled focus ring with a scale, three knurled turrets with numbered skirts, turned grooves, a brass band, split ring mounts and a coated lens.
- The star on the sniper's cocking piece was painted out.
- `tools/arms/suit.py` paints brown leather gloves (stitched seams along the sides of the fingers, a knuckle panel, creases, worn fingertips) and a canvas sleeve with weave, seams, folds and a dirty cuff. The same functions move the vertices and paint the shade of the folds, so both always agree.
- `tools/arms/mark.py` draws the small clock sign and the lettering that the engravings share.

## Sights to fit

`public/arms/optics.glb` (2.7 MB) is modelled and painted from code in `tools/arms/optics.py`. It holds four sights, each as a housing and a `_glass` part, and the side bracket that carries them on the carbine. What a sight costs and changes stands in `src/sim/fittings.ts`.

| Sight | Gun | In the glass | Triangles |
| --- | --- | --- | --- |
| Meridian 1x | carbine | red dot, a minute track on the bezel as on a watch | 30,300 |
| Open Heart 1x | carbine | ring and dot in a wide window, a balance wheel below it | 7,300 |
| Regulator 2.5x | carbine | the town enlarged, an etched cross with drop lines, a lit dot | 17,700 |
| Small Second 1x | pistol | red dot in an open frame | 4,400 |
| Observatory 8x | sniper | no part on the gun: another crosshair in the picture of the scope | none |

- `rig.dress(hanger)` takes anything with `hang(arm, root, fit)`. It runs once at setup and only registers the hanger. `wear()` in `rig.ts` calls `hang` when the `fit` object of a gun changes, never each frame, and `hang` may return the line the eye takes. `eye` in that line is how close the eye comes: 150 mm for the Meridian, which makes its ring 40 percent of the picture high and its glass 27 percent. Everything around the ring stays in view, nothing is blacked out.
- A gun with a mark `seat` carries the sight there, as the Metronome does. Its flip-up sights fold down meanwhile (`src/view/arms/fittings.ts`). The carbine has none, so the bracket comes with it. `<sight>_foot` is the point that stands on the seat, `<sight>_eye` the middle of the rear opening.
- The dot is not painted on the glass. It shows where the gun's own axis meets the picture, so it stays on the target while the gun sways and leaves the glass when the eye is off the axis, as in a real sight.
- The Regulator needs the picture of the town without the gun. `render/index.ts` keeps a copy of it whenever `separate` is false: without multisampling, or with multisampling while `WEBGL_multisampled_render_to_texture` is present. Only a multisampled target without that extension is bound directly (`target.texture`), and its glass reads that. The camera zooms by 1.6 and the glass by another 1.56: 2.5 in the glass, and the street around it only by 1.6.
- The carbine's own front sight stands in the middle of the glass. `tower` in `feel.ts` says where it begins, and it fades while the gun comes up.
- Occlusion below 0.12 in a painted map also keeps direct light out. Nothing on the arms casts a shadow on itself, so the low sun used to light the inside of the tubes.
- A copy of every sight hangs hidden in the arms from the start, so its materials are built with the rest and the first change does not stutter.

## Muzzle, front grip and magazine

`public/arms/fittings.glb` (1.1 MB) holds the other parts of both rifles, modelled and painted from code in `tools/arms/fittings.py`: `brake`, `hush`, `crowngrip`, and one `mainspring` per rifle, because each magazine ends in its own shape and angle.

- `createFittings` in `fittings.ts` hangs them. The muzzle part sits on the mark `muzzle`, the front grip at `FRONT_GRIP` in `grips.ts`, and the longer magazine on the mark `foot` of the moving magazine, so it comes out with the magazine in a reload.
- The flash leaves the end of the brake or the silencer: `beyond` says how far that end lies ahead of the bare barrel.
- With the front grip on, the left hand takes the hold `grip` in place of `gun`. Both are baked into `grips.json`. `UPRIGHT` in `tools/arms/wrist.ts` holds the limits for a hand on an upright grip, which turns like the trigger hand.
- Bench: `lab/arms.html?shot=fit-<carbine|repeater>-<loud|quiet>-<hip|ads|fire|sprint|reload-56|left|right|low|bare>`. `loud` is brake, grip and long magazine, `quiet` is silencer, grip, long magazine and the Meridian.

## Wrist chronometer

`tools/arms/chrono.py` adds it to `arms.glb`, bound to the left forearm, 67 mm behind the wrist and turned to the side the camera sees. The case is 52 mm across and the dial 38 mm: cream enamel, black numerals with IIII, blued hands, a balance wheel between ruby bearings in an open window. The strap follows the real section of the sleeve, and the cloth is pressed in under it.

- The second hand ticks twice a second on a loose spring (9 Hz, damping 0.34). When `slow` passes 0.5 a second spring overruns by about 16 degrees, just under three marks, and brings it to rest. Time counts as running again below 0.25, so a value that hovers does not make it twitch.
- 48 marks around the dial are the gauge for `state.charge`. Their texture coordinate runs around the dial, so one number decides how many are lit. They are bone coloured in normal time and cold cyan while time stands still.
- The same value lights the sleeve, the glove and the gun near it. That light falls off as 1 / (1 + 420 d²) with d in metres, so it stays within a hand's width.
- The watch follows the arm, never the other way round. Up to v0.4.4 the carry pose lifted the left elbow until the dial cleared the bar at the bottom of the screen. The forearm then lay flat across the picture while the hand went straight up to the rifle, and it read as a broken wrist. The dial now sits where a natural arm puts it: above the bar on the rifles (the sniper's hip pose was raised 9 mm for it, in `feel.ts`), at the lower edge under the launcher.

## Characters

`wear(look)` on the arms changes sleeve and glove to those of a character from `src/sim/cast.ts`. The surveyor is what `arms.glb` holds: this look loads nothing and stays as it was, pixel for pixel. For each of the others `public/arms/cast/` has four files, loaded only when that character is asked for.

| File | What it holds |
| --- | --- |
| `<id>.webp` | colour, 2048 by 2560. The upper 2048 rows have the layout of `arms.glb`, the rest holds the cuffs and rings |
| `<id>-normal.webp` | relief, 1536 by 1920, same layout |
| `<id>-orm.webp` | shade, roughness and metal, 1024 by 1280, same layout |
| `<id>.glb` | the cuffs, rings, buttons and plates of both arms, no pictures |

| Character | Sleeve | At the wrist | Glove | Download |
| --- | --- | --- | --- | --- |
| aviator | worn red-brown leather | turned leather cuff with two rows of stitches | olive-brown leather, brass stud | 0.53 MB |
| diver | coarse stained canvas | brass ring with eight nuts, verdigris around them | thick dark brown leather, heavy seams | 0.64 MB |
| watchman | wet black oilcloth | wide open cuff with drops of rain | black leather, padded knuckles | 0.45 MB |
| astronaut | faded orange suit cloth | aluminium ring with grip, marks and latch, cloth gathered into it | black rubber, bellows at the joints, grip dots on the palm | 0.40 MB |
| surgeon | blue-black wool | deep turned cuff, three pewter buttons, drops of wax | waxed black-brown leather | 0.49 MB |
| engineer | black ripstop | two bone-white bands, orange stripe | black, 15 grey plates on knuckles, fingers and thumb | 0.58 MB |

The download counts the mesh as the build packs it. `test/arms-outfit.test.ts` fails at 0.7 MB.

- The pictures go into the material the arms already have, so no shader is built when a character is put on (counted: 17 programs before and after). The cuffs are skinned meshes with the same material for the same reason, although all of them but the plates hang stiffly on the forearm.
- The last call wins, whatever order the files arrive in. Until they arrive the old look stays. If they do not arrive it stays too, with a warning, and the next call tries again.
- Whatever is no longer worn is freed: textures, meshes and the decoded pictures. The pictures of the surveyor stay, because the game lets go of their source after the upload and could not send them again.
- The launcher and the thrown tools have their own pair of hands. `createReach` reports every pair to `OUTFIT`, so all of them change together.
- The watch stays on everybody. Its puffed band is painted as the sleeve of the surveyor, so those triangles are left out for the others, and the cuff from `<id>.glb` takes their place. It is pressed in under the strap in the same way.
- Putting a character on sends about 50 MB to the graphics card at once, which holds the page for 50 to 60 ms on a Mac with 8 GB. Going back to the surveyor takes 2 ms. Call `wear` in a menu or before a match, not in a fight.
- `SHINE` in `outfit.ts` scales the reflected surroundings. Only the watchman has more, because the oilcloth is wet.

How they are made: `tools/arms/cast.py` reads the finished `arms.glb`, finds the place in space of every texel and paints there with the materials of `cloths.py`, so stains and folds run across the borders of the texture. `cuffs.py` sweeps profiles around the measured section of the sleeve and writes the meshes. `looks.py` says what each character wears. Sizes are in millimetres, except where they go into a helper of `suit.py`. One character takes 8 seconds.

- Large soft folds of the sleeve come from the relief in `arms.glb`, smoothed until the weave of the canvas is gone.
- Under the amber sun every tone gets warmer and brighter. The blue of the wool and the orange of the suit are therefore duller in the picture than they look in the game.
- Black cloth looked like brown satin, because its own colour was weaker than the 4 percent that every surface mirrors. `matt` in `cloths.py` marks it as half metal and raises its colour to match, which halves the mirror and keeps the colour.
- Blacks darker than 5 percent in the picture vanish indoors, so the black gloves and sleeves start there.
- A cuff casts no shadow, so the dark inside, the shade under its rear edge and the shade around plates and nuts are painted.
- The rings end 10 mm behind the wrist. No skin comes through them in any pose of `tools/arms/rig.ts`.

## The supporting arm

The left arm of the long guns was measured against eight recorded rifle clips (standing, aiming, walking, sprinting, reloading), with the same formula for both. `bendOf` in `tools/arms/wrist.ts` is that formula.

| Left arm, all held poses | Recorded clips | v0.4.4 | Now |
| --- | --- | --- | --- |
| Forearm turned (0 handshake, 90 palm up) | 115 to 151 | 55 to 204 | 73 to 123 |
| Hand bent back | -7 to 32 | -20 to 42 | 7 to 40 |
| Hand bent towards the thumb | -7 to 29 | -7 to 29 | -14 to 24 |
| Slope of the forearm in the picture, at the hip | none | 10 to 32 | 61 to 68 |

- `SHOULDERS` and `CARRY` in `reach.ts` place the shoulder low, slightly left and close to the body, so the forearm comes up from below in line with the hand. `out` is how far the elbow swings aside: 0.35, a little away from the body. At 2.2 the elbow stands as high as the hand.
- The hand lies under the fore-end in the `foreend` grip with the palm up, and `thumb` lays the thumb forward along the side. Without a target the thumb stands upright and covers the sights.
- The web of the thumb has to lie on the gun. The fitter only lifts the palm until one spot touches, so the hand also has to be moved to the right (`at`, 10 to 18 mm) and turned in (`turn`, 10 to 19 degrees about the vertical), and 4 in `around` closes the thumb. In v0.4.5 the hand sat in the middle under the gun with a straight thumb: ground showed between the thumb and the wood, and in a sprint two fingertips of the rifle hand stood above the receiver as if cut off.

| What the player sees, 1920 by 1080 | Sniper v0.4.5 | Now | Carbine v0.4.5 | Now | Pistol v0.4.5 | Now |
| --- | --- | --- | --- | --- | --- | --- |
| Ground beside the thumb at the hip, px | 5204 | 588 | 4280 | 388 | 4156 | 1760 |
| The same in a sprint | 4352 | 1480 | 8132 | 2220 | 3876 | 2428 |
| Fingertips cut off from the hand in a sprint, px | 196 | 196 | 1536 | 32 | 0 | 0 |

- `seen` in `tools/arms/seen.ts` counts both. It draws the gun and both hands from the player's eye without a graphics card: a pixel of ground counts when the gun lies on one side of it and the thumb or the palm on the other, at most 68 px away. The 196 px of the sniper are one fingertip between the rings of its scope.
- The launcher is heavier and sits lower, so `SAW_CARRY` has its own shoulder for aiming (`aim`). With the shared one the arm was stretched to 14 degrees.

## The trigger arm

| Right arm, held poses without aiming | Recorded clips | Sniper in v0.4.4 | Sniper now | Carbine and pistol |
| --- | --- | --- | --- | --- |
| Forearm turned | 18 to 58 | 133 to 151 | 41 to 72 | 52 to 90 |
| Hand bent back | -26 to 30 | 9 to 35 | -1 to 24 | -5 to 19 |
| Hand bent towards the thumb | -24 to 22 | -28 to -25 | -28 to -27 | -29 to -28 |
| Slope of the forearm in the picture, at the hip | none | 153 | 133 | 122 |

- The sniper has no pistol grip. Its hand comes level with the stock, closes the lower fingers under it and the thumb over it, and rests the trigger finger along the side. Before, the fingers pointed down and the thumb lay along the right side, which looked like a brown tube running out of the picture.
- 4 in `around` lets a thumb with a target close: the first bone points at the target and the other two bend until they touch. Without it the thumb stays straight and its tip floated 30 mm above the far side of the stock.
- The sniper has its own right shoulder in `CARRY`, higher and further out than the one of the carbine, because its hand lies flatter.
- While aiming, the right forearm is below the picture, so the test leaves that pose out.
- Where the limits in `TRIGGER` come from: `back` and `thumbward` are the recorded range, widened by at most 6 degrees. `turned` runs from the recorded minimum to palm up (90) with 3 to 5 degrees of room, because sprinting and drawing turn the hand further than the clips do. No clip says how the arm should lie in the picture, so `slope` is the range of the carbine and the pistol in the same poses (122 to 143) with 7 degrees of room on each side.

## Rebuilding

```bash
bash tools/bpy-setup.sh
bash tools/arms/build.sh            # or name parts: sniper carbine pistol suit
python3 tools/arms/repeater.py      # the second rifle, then bake.ts and halves.py
python3 tools/arms/optics.py        # the sights
python3 tools/arms/fittings.py      # muzzle, front grip and magazine parts, then bake.ts and halves.py
node tools/arms/bake.ts             # only refit the grips
python3 tools/arms/cast.py          # only the characters, or name them: cast.py diver surgeon
```

`build.sh` ends with `tools/halves.py`, which writes the half-size copies of new pictures for the quick start (`docs/world.md`, Small pictures first). Run it after any other change to a picture in a model.

The order matters for the arms: `suit.py`, then `chrono.py`, then `bake.ts` and `cast.py`. `chrono.py` needs the finished sleeve and adds its parts to the file that `suit.py` wrote. It takes an older chronometer out of the file first, so it can be run again on its own.

Sources download into `/tmp/arms-cache`. `ARMS_LOOK=1` writes layout plots to `work/look/`.

Fitting all twelve grips takes about 1.5 s, so `tools/arms/bake.ts` stores them in `public/arms/grips.json`. Each entry carries the grip it was fitted for. A changed entry in `grips.ts` is refitted at load, but a changed mesh is not noticed, so rerun the bake after rebuilding a model.

## Behaviour the game relies on

- Everything advances on `frame.dt`. Reload, cycle and draw are read straight from their 0..1 values.
- `turnX` is the yaw delta and `turnY` the pitch delta, in the contract's convention.
- At `aim` 1 the sight line lies exactly on the view axis. Sway, bob and breathing fade out, and only recoil and a trace of roll remain. The viewmodel field of view is 46 degrees and widens to 104 percent for the carbine when aimed.
- `trim` in `feel.ts` can scale a weapon about its sight line while aimed. Every weapon now keeps full size. Each grip point follows the scaled matrix while the hands keep their size.
- Into the scope the eye comes to the eyepiece. All shares are in `src/view/scope.ts` and belong together. From `aim` 0.65 to 0.95 the eyecup moves from 120 mm to 31 mm in front of the eye, in even steps of size, while the black mask closes from outside. From 0.72 to 0.9 the glass opens from its centre. At 0.95 the open glass is 10 percent larger than the lens of the final picture and everything outside is black, so the rifle can leave without anyone seeing it. The zoom runs to 1.25 until 0.8 and then on to the full value. Before this the rifle left at 0.8 within one frame, with the eyepiece in the middle of the picture. Recoil fades out with the distance, because a rifle 31 mm from the eye would otherwise kick through the camera. The game drops out of the scope between 12 and 85 percent of the bolt cycle so the action is seen.
- A reload in the scope first takes the rifle from the eye along the sight line (until `aim` 0.65) and only then turns it. Near the eye 10 mm to the side are 18 degrees.
- The aim belongs to the weapon it was raised with until it is back at zero (`createRaised` in `src/view/scope.ts`; the camera, the mask and the breath line ask it). Without this the scope vanished in one frame when the weapon was changed, and an aimed carbine opened the scope of the sniper for a moment.
- The opening in the glass is a disc that writes only depth (`iris` in `rig.ts`). It is drawn first, 6.4 mm inside the eyecup, and whatever of the rifle lies behind it is left out, so the street shows through. It needs no change to any material.
- `kick` is a short extra jolt on top of the climb the simulation already applies: 0.022 rad sniper, 0.005 carbine, 0.03 pistol.
- `flip` in the pistol's recoil is a shaped curve on top of the springs. The muzzle rises in 55 ms, hangs, and is driven back down over 190 ms with a 6 percent overshoot. Measured at the hip it peaks at 0.40 rad (23 degrees, was 0.19) and 76 mm back, with 0.026 rad of camera kick, and is within 0.02 rad of rest when the next shot is due at 0.26 s. Follow-up shots keep full strength.
- `weight` slows the sway, sprint and settling springs of heavier guns. Recoil pushes back more and climbs less than before, with more damping. Finishing a draw, a reload or leaving aim gives the weapon a small settling nod.
- On a change of weapon the old one is put away first (`away.ts`): during the first third of `draw` (0.12 s) it drops 0.36 m with growing speed, muzzle dipping, hands still on it, and only then the next one is shown, which is below the picture until then. Before, the old weapon vanished within one frame. It follows `draw`, not time, so it also holds while time is slowed. A weapon that was hidden or scoped is swapped at once.
- Walk bob uses the camera's cadence of 1.9 rad per metre. Landing strength and strafe lean come from the camera's own movement.
- Every reload ends by working the bolt or charging. The pistol's slide locks open at `ammo` 0.
- `hidden` and the scoped state (`aim` 0.95 and more) set `root.visible` to false.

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
| repeater reload (1.9 s) | magazine out 0.15, seated 0.575, bolt released 0.735, no charging handle |
| pistol reload (1.5 s) | magazine out 0.2, seated 0.52, rack back 0.75, home 0.8 |

## Lighting

Meshes are on `ARMS_LAYER`. `world.light(root)` runs once, then `castShadow` is cleared and `receiveShadow` set. The shader additions are chained after `world.light()` and sit before `#include <lights_physical_fragment>` and `#include <lights_fragment_end>`, so the world's probe patch still applies.

The world replaces reflections with flat ambient light indoors and in dim places, which made metal look like grey plastic. `look.ts` reflects two photographs instead, a street and a canteen, packed one above the other into `room.webp` (512 by 512, 28 KB) with the sun of the street turned to the sun of the game. `gunShelter` blends from one to the other under a roof, `world.ambient` sets their brightness and 40 percent of their tint, and a lobe toward the sun is added on top. Outdoors a quarter of the real environment is mixed in. Two narrow view-space strips keep edges readable. Ambient light has a floor of 0.11 and direct highlights are compressed. Rain lowers roughness, darkens wood a little and adds beads with their own slope and highlight on upward faces. Indoors the wetness eases down to 40 percent and the beads disappear, because without a sky to mirror they look like white specks. The stage must not rebuild the shadow map during the arms pass, or world casters drop out of it.

A material can override the finish in its file: `extras: {"finish": {...}}` on the GLB material. `gloss` scales its reflections, `detail` and `scale` set the fine grain, and `turned` bends the highlight into the two fans of a lathe-turned or ground disc. The fans depend on the direction of the grooves and not on the texture, so they stand still while a saw blade spins.

The pistol takes 85 percent of the reflection strength. The light was tuned in the real game, where `world.ambient` is near 0.3 outdoors and 0.07 in a dim room.

## Checks

`node tools/bench.ts arms [filter] 960x540` captures hip, aim, fire, sprint, cycle, reload, 21:9 and 4:3, shade, close side views and bare views without hands into `shots/arms/`. `diver-` as filter captures one character with all three weapons, in two reloads, in shade, with the time stopped and from close by. `&look=diver` as fourth argument puts that character into every other shot. After `npm run build`, `node tools/arms/capture.ts shots/held [names]` captures held poses in the real game in sun, against the sun and in a dim room.

- `test/arms-rig.test.ts` checks 513 poses (three weapons, three aspect ratios, aim, sprint, draw, reload and cycle) for visible sleeve ends. The sleeve is extended about 0.67 m past the elbow for this.
- The same file and `test/gadgets-view.test.ts` check the supporting arm of both rifles and the launcher in every held pose (hip, aim, half aim, sprint, crouch, draw) against the range of a human arm, with the limits in `tools/arms/wrist.ts`. All 24 of those poses failed in v0.4.4. The trigger arm of all three weapons is checked the same way in every pose without aiming, reloading or cycling, where the sniper failed in all of them.
- The same file draws all three weapons at the hip and in a sprint with `seen` and allows 3000 px of ground beside the thumb and 250 px of loose fingertips. All six pictures of v0.4.5 fail it.
- Wrists drift 0.000 mm against the weapon over 90 frames of sway and recoil, since hands are placed directly in weapon space.
- The front and rear sights of the shipped carbine and pistol project to screen centre when aimed, and a test pins the drill timings. Another checks that the pistol's flip and kick recover within 0.26 s over three shots.
- All five fingers of every carrying grip touch the mesh, pressed 0 to 0.3 mm in. On the bolt knob the ring and little fingers stay curled off it by design. The index finger sits 8 mm off the carbine's charging handle and 23 mm off the pistol's magazine, as before.

## Traps

- With Vite's `base: './'` a page under `lab/` would fetch `lab/arms/...`. `rooted` in `index.ts` steps up one folder there.
- The `foreend` grip holds the thumb upright, which covers the sights on these tall fore-ends, so it needs a `thumb` target. `break_open` lays the thumb along the side by itself, but it turns the palm away from the wood and only fits an arm that comes in flat from the side.
- The fitter curls a thumb until it touches, which hooked the pistol's support thumb upright. `thumb` on a grip straightens it and points it at a spot in weapon space. Add 4 to `around` when it should then close round the weapon.
- A hand whose five fingers all touch can still look wrong, because `gaps` says nothing about what shows between the hand and the gun. Run `seen` after every change of a grip and look at the hip and the sprint at full size.
- Edge wear has to come from distances on the mesh, not from distances in the texture. Measured in the texture it drew zebra stripes along every seam of the atlas.
- A dark surface under the storm turns navy, because its own colour is weaker than the sky it mirrors. Lower its `gloss` or its metalness before making it lighter.
- The build looks for pictures in every model. A `.glb` without any still needs an empty `images` list, or the build stops. `cast.py` writes one.
- Gun poses in the drills are absolute camera-space poses. A mark with only a time means the hip pose.
