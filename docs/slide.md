# The slide

Crouch pressed on the run starts a slide. Standing or walking it stays a crouch. Jump leaves a slide with its speed, crouch again is up at once.

| File | What it does |
| --- | --- |
| `src/sim/slide.ts` | the rules and every number, as `SLIDE` |
| `src/sim/player.ts` | calls them before it moves a player |
| `src/sim/body.ts` | eye height and hit zones while down (`slid`) |
| `src/game/carry.ts`, `src/input.ts` | a press always starts a slide, also when the toggle stood on crouch |
| `src/view/soldiers/skid.ts` | the pose others see |
| `src/view/arms/motion.ts`, `src/view/camera.ts` | cant of the weapon, tilt, width and height of the view |
| `src/game/skids.ts`, `src/view/fx/skid.ts` | when it scrapes, and the spray or dust |
| `tools/audio/skid.py` | the scrape, dry and wet |

A shot during the slide is as loose as its speed says (`accuracy.ts`): like a run at the start, close to a crouch at the end. The slide adds no rule of its own.

## Rules

- It needs the ground, forward held, the run key and 0.7 of full pace. Pressed a moment too early or in the air, it starts as soon as it can.
- Speed rises to 1.24 times the run over the first 0.12 s. Then drag grows from 4.5 to 9.5 m/s per second. It ends after 0.85 s or below 2.8 m/s, in a run if the run key is held, else in a crouch.
- It goes its own way. Looking around does not turn it, and holding a direction bends it by at most 0.8 rad per second.
- Slopes add or take up to 7 m/s per second. A wall stops it. Over an edge the body falls on with its speed, still lying, until the slide ends by its time or its speed.
- Walls and ceilings meet the body at the height of a crouch, not of the slide. A slide ends by itself, and a body that fitted under a low edge only lying down would be stuck there.
- Aiming and firing go on. A dash with the knife ends it.
- In held time it covers the same way in more time.

`tired` keeps it from being the best way to travel. It is 1 after a slide and falls to 0 in 4.5 s. A tired push is 0.84 instead of 1.24, and the sprint comes back at 0.6 of its rate. A search over the moments to slide, jump and slide again found nothing that beats running by more than 0.7 percent. `test/slide.test.ts` holds that under 1 percent, so run it after every change of a number.

## State

| Field | Meaning |
| --- | --- |
| `slide` | seconds in the slide, 0 for none, -1 in the air after it ended there, by a jump, by its time or by getting too slow |
| `low` | 0 to 1, how far the body is down |
| `tired` | 0 to 1, how much of the push is missing |
| `ducked` | this press of crouch has been used |

The own state carries all four at its end. Everybody else gets one byte with `low`, as the second of the late bytes of a fighter. An older page skips both, and an older server sends neither, which reads as standing. The crouch key needs no new bit in an order. But the same order means a slide on one side and a crouch on the other when page and server are of different age, and the own position then jumps with every slide. So the server goes live first, and a page from before it feels those corrections until it is loaded again.

`src/sim/past.ts` keeps `low`, so a shot is judged against the body the shooter saw.

## Look

- Others see the left leg stretched, the right one folded under, hips on the ground and the back leaning away from the way. The body rattles while it is fast and comes forward as it slows.
- The pose is laid over the cycle with a spring. Ankle and toe never go below the floor on the way in and out.
- The sides are fixed, because the hit zones are. A pose that picked its leading leg would need a bit for everybody.
- The lowest point of a body in a tilted hip is the tank on the back. Tilting the hips more lifts the whole body off the ground. The back leans from the spine instead.
- A body that touches the ground with something is lifted by at most 4 cm. Without that limit the long coats of the Watchman and the Surgeon held them half a metre up. Coats are cloth and keep off the floor by themselves.
- A long gun is turned back under the shoulder by the lean of the chest and pushed 9 cm forward (`level` in `hold.ts`), and both elbows hang. Without it the right wrist bent 115 degrees; now it is 74, and a standing aim is 75.

## Checks

`node tools/bench.ts soldiers skid 1920x1080` draws the way in, the slide and the way out from three sides, and the pose with every weapon. `node tools/bench.ts cast skid 2240x700` draws all seven characters.

`node tools/film.ts slide,slidegear,slidepast,slidefront` films it in the game: first person, every weapon, from the side and from ahead. The three rounds of a take end in a run, by a second crouch and by a jump.

`test/net-slide.test.ts` runs a sliding player through a host, 150 ms away with lost packets, and compares both sides.
