# The knife: M-12 Second Hand

One key strikes from any weapon (V or F, `melee` in `src/binds.ts`). Key 6 takes the knife in hand: fire slashes, aim stabs.

## Rules (`src/sim/melee.ts`)

| Blow              | How                           | Lasts  | Lands after | Reach  | Damage                             |
| ----------------- | ----------------------------- | ------ | ----------- | ------ | ---------------------------------- |
| `quick`           | V or F, whatever is held      | 0.70 s | 0.17 s      | 1.85 m | 70                                 |
| `slash`, `return` | fire with the knife, by turns | 0.50 s | 0.15 s      | 1.85 m | 70                                 |
| `stab`            | aim with the knife            | 0.86 s | 0.28 s      | 2.35 m | 100                                |
| `hack`            | a bot                         | 1.15 s | 0.46 s      | 1.9 m  | 70, on a person 45, from behind 60 |

- A strike into the head or the back kills. The back is the half behind the shoulders (`fromBehind`). The Warden has 1,600 health and only takes more there: three times the damage from behind or into the pack, 0.8 times elsewhere.
- One blow, one target: the nearest body inside a narrow cone with a clear line to it. Without one the blade meets what is in front: a pane breaks, a barrel loses 20 of its 40, a wall leaves a mark.
- **Lunge:** with an enemy within 2.6 m near the middle of the view the player is carried to 1.15 m before them, at 9 m/s at most. It is a wish to walk, so walls stop it, and it does not step off an edge.
- A strike stops a reload and a shot in progress. A press in the last 0.24 s of a strike is kept for the next one (`KEEP`), an earlier one is let go, so that hammering the key does not queue up blows nobody wants any more.
- A press of the aim button is one stab, however long it is held. With aim as a toggle the latch is let go at once while the knife is in hand (`orders` in `src/game/carry.ts`). Otherwise every second press would do nothing, and the next gun would come up aimed.
- Stopped time does not slow the blow of the one who stopped it.
- Bots strike within reach, later than a person would, and never two at once on the same person.
- With the knife in hand a person walks 12 percent faster.
- Online the browser predicts its own strike, see [online.md](online.md).

`src/sim` knows nothing about a hit stop. The short halt of the blade in the target is a matter of `src/view/gadgets/knife.ts`.

## Picture

| File                          | Role                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `tools/gadgets/knife.py`      | builds the model: `public/gadgets/knife.glb`, 320 mm, 22,000 triangles, 1.15 MB               |
| `src/view/gadgets/cuts.ts`    | every pose and path: where the grip is, where the forearm points, where the thumb is          |
| `src/view/gadgets/knife.ts`   | plays them, with sway, sprint, halt and trail                                                 |
| `src/view/gadgets/grips.ts`   | `KNIFE_GRIPS`, the fist round the handle                                                      |
| `src/game/swap.ts`            | who is on the screen: the gun dips for 0.1 s, the knife strikes, the gun is back after 0.66 s |
| `src/view/soldiers/stroke.ts` | the strike of a soldier seen from outside                                                     |

A pose is given by the forearm and the thumb, not by the knife. The turn of the blade follows from them, so the wrist cannot be forgotten. `lean` is the angle between forearm and handle. `CUTTING` in `tools/arms/wrist.ts` holds the limits: 25 degrees back or forward, 30 towards the little finger, 12 towards the thumb. `test/knife-view.test.ts` measures every frame of every blow against them, and the moment the tip crosses the middle against the moment the rules let it land.

The handle lies at the roots of the fingers, not in the middle of the palm. Further back the fingertips only touch its near side and the hand looks open. The fist sits close below the guard: higher up the index finger meets the guard and points past it.

The blade is blued, its bevel and edge are ground bright. They are only half metal in the map. As full metal they showed nothing but the dark part of the sky and looked black from the player's eye. `STEEL` in `src/view/gadgets/index.ts` raises the reflections of the knife by 70 percent, and at rest the wrist is turned so that the flat of the blade catches the same light strip as the guns.

`node tools/bench.ts knife '' 1280x720` shows every step of every blow and the hand from four sides. `node tools/shots.ts shots/town knife=0.9,1.37 1280x720` shows it in the town, the takes `behind` and `hacked` show a strike from behind and a soldier who strikes.

## Names and sounds

A kill with the knife is a Short hand, one from behind is Behind time. See [badges.md](badges.md) and [audio.md](audio.md).
