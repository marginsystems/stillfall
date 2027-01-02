# The kill cam

When another person kills you in the live match, the camera leaves your body, flies to them while the last seconds run backwards, and then shows the kill in slow motion from behind their shoulder. It ends on the hit and hands over to the usual return. A kill by a custodian, a fall or an own mistake shows nothing. The match itself goes on underneath, for everybody else and for the own page.

`game.killcam` is the switch. It is `true` from the start and may change at any time; `false` also ends a film that is running.

## Files

| Path | What it does |
| --- | --- |
| `src/net/tape.ts` | keeps the last six seconds of what the server sent and cuts out the part around the own death |
| `src/game/deed.ts` | finds the deadly shot, throw or blow in that part, and sets the times: leave, arrive, shot, hit, end |
| `src/game/killcam.ts` | a second `World` that stands still except for the tape: bodies, rounds, thrown tools, panes, and the events told again |
| `src/view/flight.ts` | plans the whole way of the camera before it starts. Plain numbers, no Three.js |
| `src/view/handover.ts` | takes the camera over from the fall, with the speed and the turn it has at that moment |
| `src/game/replay.ts` | decides when a film starts and ends, and what Space does |
| `src/view/hud/credits.ts` | name, weapon and distance |

The view reads a `World`. So the film is a second `World`, drawn in place of the live one, and `src/game/present.ts` needs few changes for it.

## Time

Seconds are counted from the death.

| Moment | At | What happens |
| --- | --- | --- |
| leave | 0.38 | the camera leaves the body, time turns round |
| arrive | 1.83 | behind the shoulder, about a second before the shot |
| shot | about 3.0 | the round leaves the barrel |
| hit | about 3.85 | name, weapon and distance |
| end | 4.9 at most | the page asks for the return by itself, the picture goes dark as before every return |

The server needs no change. It lets people return some time after a death when they ask (`REDEPLOY`) and later by itself (`PATIENCE`), and the film is over before that. Space is remembered from the first moment and sent as soon as the server takes it; until then the corner counts down. The trigger does nothing during a film: it is usually still held from the fight.

## Why it is built on the raw pictures of the server

- The own body runs ahead of the server and everybody else is shown a little late. Played back as seen, the shot would miss. The pictures of the server hold all bodies in the same time.
- The server moves the victim back for the shooter, by up to 15 ticks. So the film does that too: `deed.late` is the delay at which the shot line passes closest to the body, and everybody except the killer is shown that much earlier.
- Dead bodies have no place in a picture of the server. A body gets its last place from before the fall.
- Live bodies keep their number in the film, so nobody is dressed again. Bodies that die inside the tape, the own one included, get a number of their own (`AGAIN`).

## Traps

- `w.scale` is negative while time runs back. Everything in `src/view/fx` that counts down must use the amount, not the sign. Soldiers get `pace: -1`, so their own time stays positive.
- `w.slow` stays 0 during the rewind, or the rain hangs in the air instead of rising.
- `frame.slow` is -1 for the town only: its clocks then sweep backwards.
- The plan is worked out in slices of five milliseconds during the 0.38 seconds before the camera leaves. A change that makes one slice long shows up as a stutter at the moment of death.
- Events of the film never reach the overlay, and events of the match never reach the town while a film runs. Panes and barrels are set right again when it ends.
- A thrown tool bends towards people, so its path is played again among the recorded fighters, where the thrower saw them. Without them it flies straight and jumps 0.9 m onto the body at the hit.
- Railings stop people and not rounds, so `cast` does not see them. The flight asks `blocked` as well.
- After the hit the look from the camera to the body is checked too. A camera beside the line of the round can end up behind the corner the victim stood at.
- The direction a shot is sent with is rough, up to 0.5 m beside the hit at 21 m. In a burst the nearest line is often the wrong round. `shotOf` adds how well the time of flight fits. It fits within a tick, except in slowed time, where a round is up to 18 ticks later: so time ranks the rounds and does not rule one out.
