# Notes

What the code cannot say by itself: reasons, measured numbers and traps. Each larger part has its own page in this folder.

## Loop and time

The rules run 60 steps a second of real time. Each step advances the world by `STEP * world.scale`. In stopped time the world runs at 0.16 and the player at 0.62. A full charge lasts 6 seconds and refills in 28, faster with kills.

Real bullet speeds are useless for dodging even at 0.16, so in stopped time enemy rounds are slowed further (about 23 m/s on screen) and the player's own rounds are sped up (about 170 m/s) to stay responsive.

## Where a body fits

Standing takes 1.8 m of room and crouching 1.25 m. A box counts as a wall for `push` when it begins below the head, so everything that lets a head get into a ceiling pushes the body out at the nearest edge of that ceiling. Under the slab of a floor that was up to 8 m away, often on the other side of a wall. In a survey of the town every second jump from a place with less than 3.2 m above it ended that way. Four rules in `walk` and `stepPlayer` keep the head out:

- A jump ends with the head at the underside.
- A head may brush a ceiling by 6 cm (`BRUSH`). Without that a rounding error in the last digit still pushed the body aside.
- A ledge within reach of a step counts as a wall when there is no room for the body on top of it.
- Whoever crouches stays down until there is room to stand.

`test/body.test.ts` tries all of them at every such place in the town.

## Ballistics

Every round is a projectile with gravity, swept each step against boxes, bodies, panes and tanks. The player's rounds start at the eye so that they land under the crosshair; the view blends them in from the muzzle over the first 25 m. Bodies are seven capsules, fitted to the joints measured on the animated soldiers in both motion sets. The head sits at 1.61 m standing and 1.07 m crouched, and sinks 6 cm at a run. The player's rounds get 15% larger targets. Each kill returns 40% of a magazine to every reserve. Impacts on the head and torso are drawn at the rendered joint.

How spread, recoil and force over distance work is in `docs/balance.md`.

The hand cannon (`pistol`) deals 55 damage up to 20 m and its round passes through one body it kills.

## Saw blades and thrown tools

`src/sim/gadgets.ts` moves the two weapons that fire no bullets. Only the player carries them. They are kept apart from `WeaponId` so that effects, arms and soldiers need no new cases.

- A saw blade flies level at 62 m/s, bends gently toward a foe within 10 degrees, passes through up to four kills and bounces off walls three times. After a bounce it seeks foes in a much wider cone.
- A thrown tool leaves at 40 m/s under gravity. Its launch is lifted by exactly the drop over the distance to the foe nearest the crosshair, up to 40 m away, so it lands where it was aimed. With no foe there, the distance to the wall ahead is used, held between 8 and 30 m. `lead` therefore adds no drop for either weapon. Spent blades and tools lie on the ground for 6 seconds.
- Both get 60 to 70 percent larger targets and run 2.6 times faster than the world in stopped time.

## Kill chains

Kills less than 12 seconds apart form a chain, which ends when the player dies. The window is long on purpose, so that the rising pitch of the kill sound and the announcer carry across a lull. Each kill sends a `chain` event with the count.

## Names of kills

Meridian's reference clock broke at 7:42 and the storm has stood still since, so a kill is named after time. `src/sim/awards.ts` holds every name once. `awardsFor` turns a `chain` event into the awards it earned, the most important first. The overlay and the points read from it. The announcer speaks recorded lines, so `callouts` in `src/game/carry.ts` maps the same event to its own keys: a renamed kill also needs a new line in `tools/audio/lines.json`. The `chain` event carries `felled`, the number of enemies the same round has killed. [badges.md](badges.md) describes how a kill is shown.

## Bullet camera

When the player fires, the path is traced ahead. If the round will kill and the shot is notable, the round is guided to its target and time is scaled so the flight takes 1.5 to 2.6 seconds. At most one every 22 seconds.

In flight the drawn round is eased from the capsule onto the rendered joint. After impact the world eases from 0.25 to 0.8 speed over 2.1 seconds, about 1.2 seconds of animation. An earlier version showed only 0.36 seconds and the target barely moved. The camera follows the rendered chest, since a falling body can travel two metres.

### Through shots

A sniper round from the player that kills with a headshot leaves a hole through the head. In the bullet camera a hit to the chest or gut does too, except on the Warden. The guided round counts as hitting the part it was aimed at, and `through` is cleared if it strikes anything else.

After such a hit the world runs at 0.06 for 1.6 seconds (`LINGER`), about 0.1 seconds of animation, before the usual aftermath. The animator holds the head still for that long. Effects run at no less than 0.22 during the hold so that sparks have time to spread.

Unless another foe stands behind, the simulated round still stops at the target. The round seen leaving the far side is drawn by `src/game/present.ts` along the axis of the hole, which can lie several centimetres from the capsule.

`src/view/soldiers/bore.ts` cuts the hole in the bind pose, so it follows the head. Rays through the triangles of that body part, lenses included, find where the surface lies at 16 points around the rim. The material discards fragments inside the cylinder or shades the inner wall found by intersecting the view ray with it. A matching depth material lets sunlight through. The inside is scorched and glows as it cools, and sparks and chips replace the blood.

The camera takes its place beside the target before impact, on the side the face is turned to, then swings onto the axis to look through the hole.

### Collateral kills

The player's sniper round passes through up to two bodies, so one shot can kill three. After each kill `src/sim/collateral.ts` looks up to 30 m along the line for another foe whose head or chest lies within 0.4 m of it, plus 4 cm per metre up to 1 m. The round is steered into that foe and always kills. The Warden is never part of such a line, and rounds fired by bots are unchanged.

A shot lined up this way from more than 6 m starts the bullet camera whenever 6 seconds have passed since the last one. The targets are chosen when the shot is fired. Between targets the world runs at 0.02 and the round is placed directly along its path: it creeps out of the body for 1 second, then crosses the gap in 1.2 to 1.9 seconds. Bodies already hit stay nearly still until the last one falls.

The hole in each body but the last points at the next target and is 20 percent wider. `src/view/crossing.ts` moves the camera onto the axis to look through the hole, then follows the round. After a headshot the camera dives through the hole; after a body shot it swings around the side. The last hole is held for 0.9 seconds before a wide shot of everyone hit.

## Controls and taking damage

`src/binds.ts` holds two keys or mouse buttons per action, saved with the settings. Binding a key that is in use swaps the two. By default an aim key toggles and an aim mouse button holds, so a one-button mouse or a trackpad can aim and fire together. Switching weapons, reloading and the bullet camera drop a toggled aim.

Mouse sensitivity goes from 0.05 to 3 in steps of 0.01. One count turns the view by 0.0022 rad times that number, so a full turn takes 2856 counts at 1, which is 9 cm with an 800 dpi mouse and 4.5 cm with 1600 dpi. Many shooter players use 30 to 60 cm for a full turn, and with a 1600 dpi mouse the old lowest value of 0.2 stopped at 23 cm. Aim sensitivity is a share of it, from 20% to 200%, and comes in together with the aim. The zoom slows the view on top, so at 100% a target crosses the scope as fast as it crosses the plain view.

A round that hits the player adds at most 1 m/s along the shot, a blade 4 and a blast 6. Why so little: `docs/balance.md`. `src/view/jolt.ts` throws the view on a spring away from the hit and settles in under half a second. The jolt is only drawn and does not move the aim.

## The player's own body

The player has a soldier body that the main camera never draws. Its meshes carry `userData.ghost`, and `src/view/render/split.ts` drops them from the main render list after the shadow map has taken them. The puddle reflection draws them as usual.

A true reflection of one's own body in a floor lies almost straight below the eye. `src/view/soldiers/ghost.ts` therefore leans the reflected body forward, more as the view rises, so that it shows when looking down at the water. The shadow keeps the true pose.

## Collision and navigation

The level is a list of boxes turned about y, bucketed in a 4 m grid. Navigation is a 0.5 m grid with up to four floors per cell, built at load. Only the largest connected area is used, and spawns and spots are snapped onto it.

## Bots

Bots look for targets four to six times a second. At most two prefer the player at once. Their aim error shrinks with each shot in an engagement. Damage against the player is reduced so that a newcomer survives the first contact. Before the player arrives, bots prefer the axis of the opening view, so the first fight is in front of them. After dying the player returns to a roam spot about 40 m from the nearest enemy, out of sight where possible. Left alone, eleven bots score about 13 kills a minute in the town.

Up to eight bodies stay on the ground for 30 seconds after their owner respawns.

The Warden is called at twelve points for the player's side or after 200 s, but never during a bullet camera or while the player lies dead: the eye is not where the next picture is taken from then. He enters at `boss`, on the open street. If one of nine lines from the player's eye to a body of his size there is free, he takes the nearest hidden entrance of his side instead, or the one farthest from the player if all of them are in sight (`wayIn` in `src/sim/world.ts`). Before that he could stand in front of the player from one frame to the next. His marker and his dot on the radar close in on him within half a second.

## Staged takes

`src/game/takes.ts`, `src/game/scenes.ts` and `src/game/showcase.ts` script short scenes for captures. A take may drive the free camera, and its frames then carry no overlay. `node tools/rehearse.ts` plays them without graphics and prints when each kill, blast and camera happens. Positions are chosen for this town and fall back to any clear line on another level.

## Performance

On an NVIDIA A10G at 1280 x 720 with 4x MSAA, a whole frame including simulation takes 6 to 12 ms (median), with 120 to 220 draw calls and 2 to 3.3 million triangles across the shadow, reflection and main passes. `stillfall.cost()` measures it under `?debug`.

## Hosting

`window.stillfallHost` lets a hosting page fix the seed and listen for match events. See `src/game/host.ts`.
