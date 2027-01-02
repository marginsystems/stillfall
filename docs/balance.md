# Balance

How accurate a shot is, how the weapons differ and how to measure both. The numbers live in `src/sim/weapons.ts` and `src/sim/fittings.ts`, the rules that use them in `src/sim/accuracy.ts`. The crosshair, the camera, the armory and the match server read the same ones.

## What moves a shot

Spread is the half-width of the cone a round leaves in, in radians. `spreadOf` adds up:

| Part | Where it comes from |
| --- | --- |
| at rest | `hip` from the hip, `aimed` with the sight up, 20 percent less when crouched |
| movement | `stray` of the weapon, times 0 below 1.2 m/s, rising to 1 at a walk (4.6 m/s), 2.5 at a full run (7 m/s) and 4 in the air. With the sight up 60 percent of it |
| shots before | `bloom`, which grows with each shot and fades six times a second |
| a landing | sets `bloom` to twice `stray`. Nine tenths of it are gone after 0.4 s |

- The first aimed shot of a calm stand lands within 8 cm at 60 m with every rifle.
- Pressing the other way steadies the rifle at least a quarter sooner than letting go, so the next shot is true sooner.
- Recoil is a line, not a cloud. `climb` lifts the view and the shot together. `path` pulls it aside once the climb has passed its `knee`: the Tessel goes straight up and then to the right, the Metronome goes to the left from the first shot. It is the same line every time and it runs back the same way. `drift` reads it from the climb, so it needs nothing new on the wire.
- The crosshair is `spreadOf` drawn to scale. It also shows while aiming when the shot is loose, in the air or after a landing.
- A round that hits pushes by at most 1 m/s. That stays below the 1.2 m/s at which a shot gets worse, so being hit first does not spoil the answer of somebody who stands still. Somebody on the move can still be pushed into a wider shot, by far less than before. Before, the push was up to 4.5 m/s. Blades, saws, tools and blasts still push hard.
- Bots do not use any of this. They keep their own spread in `src/sim/bots.ts`.

## Roles

`damage` holds up to `reach` metres and falls to `fade` of itself at twice that distance.

| Weapon | Its place | What it pays |
| --- | --- | --- |
| R-74 Tessel | middle distance: four hits up to 38 m, and the straighter climb | walking and jumping cost it more |
| C-16 Metronome | close and on the move: fastest fire, fastest to draw of the two | five hits up to 26 m, then six or seven |
| K-62 Longwatch | far away: one hit on head, body or arm at any distance | slow to raise, useless in the air, a second between shots |
| H-50 Maul | in the hand first, hardly minds movement | loses force beyond 20 m |
| D-9 Ripper | corners: one hit, and it bounces | six blades, and people can step out of their way |
| Toolbox | over walls | slow in the air |
| Second Hand | within arm's reach: a stab, a strike from behind | everything else |

In the live match the blade of the Ripper flies at 32 m/s (`LIVE_SAW`), does not bend towards people and has to sink 13 cm into them. Towards bots it still bends within 24 m. In the single match it keeps its 62 m/s. `node tools/balance/dodge.ts` prints the latest moment after the throw at which a step aside still works, with an exact throw at somebody who stands still:

| Blade | 8 m | 12 m | 15 m | 25 m | 40 m |
| --- | --- | --- | --- | --- | --- |
| 62 m/s, before | 0.00 s | 0.07 s | 0.12 s | 0.27 s | 0.52 s |
| 32 m/s | 0.12 s | 0.23 s | 0.33 s | 0.65 s | 1.12 s |

People need about 0.25 s to react, and the line adds 0.1 to 0.2 s. So 25 m is enough to get away, 15 m only for somebody quick, 8 m for nobody. An enemy's blade is drawn larger far away and glows (`looming`, `warning` in `flight.ts`), and it whines louder and higher as it comes (`src/audio/whine.ts`).

Every part for a rifle gives something and costs something (`test/fittings.test.ts`). A rifle with four parts wins 49 to 50 percent against a bare one, so a new player brings the same rifle to a fight as somebody at level 10.

## The lab

```bash
node tools/balance/lab.ts
```

Nothing is drawn. Simulated people play through the keys a person has, on all processors, in about a minute.

| Option | Default | Meaning |
| --- | --- | --- |
| `--range N` | 600 | shooting tests for each weapon, distance and way to move |
| `--duel N` | 900 | duels for each pair and distance |
| `--rounds N` | 120 | whole rounds of ten on the real town |
| `--seed N` | 1 | first seed. The same seeds give the same numbers |
| `--workers N` | all but one | threads |
| `--out FILE` | | keep the numbers as JSON |
| `--against FILE` | | compare with numbers kept before |

To compare two builds, run it with `--out before.json`, change the rules, and run it with `--against before.json`. It names a difference only when it is at least three standard errors wide and says how many were noise. With 1,700 numbers a few will pass by luck, so look for a group that moves together.

### The people in it

`tools/balance/shooter.ts` has three of them: new, middle and sharp. They differ in reaction (0.42, 0.30, 0.22 s), in how far the hand is off and how fast it settles while tracking, in how late they see a change of direction, in how much recoil they pull down (25, 60, 85 percent), in how often they aim for the head and how often they stop to shoot. A scope makes the hand steadier and fast movement in it harder to follow. Both sides of a duel have the same skill, and every duel is played twice with the sides swapped.

These values are estimates, not measurements of our players. So the lab is good at comparing two weapons or two builds and weak at absolute numbers. In a round all ten are such people and no bot takes part. Three carry the Tessel, three the Metronome, two the Longwatch, one the Maul and one the Ripper. Nobody holds time, calls a Full Stop or slides.

### In the tests

`test/balance.test.ts` plays a small version with fixed seeds. It fails when the rifles stop being equal choices, the Longwatch loses its distance, a jump pays off or a full set of parts beats a bare rifle. If a change is meant to do that, move the bound in the same pull request and say why.

## Measured

Before is 0.8.0. 900 shooting tests, 1,200 duels for each number and 200 rounds, on one machine in under a minute.

| Seconds to kill, before / after | 5 m | 15 m | 30 m | 60 m |
| --- | --- | --- | --- | --- |
| Tessel | 0.64 / 0.61 | 0.62 / 0.60 | 1.14 / 1.12 | 2.17 / 2.42 |
| Metronome | 0.61 / 0.59 | 0.62 / 0.61 | 1.14 / 1.28 | 2.11 / 2.53 |
| Longwatch | 0.95 / 0.84 | 1.15 / 0.98 | 1.63 / 1.68 | 2.50 / 2.56 |
| Maul | 0.93 / 0.94 | 0.99 / 0.99 | 1.59 / 1.86 | 2.60 / 2.87 |
| Ripper | 0.65 / 0.64 | 1.25 / 1.26 | 2.44 / 2.53 | 2.48 / 3.44 |
| Toolbox | 0.98 / 0.97 | 1.98 / 1.98 | 2.16 / 2.16 | 4.41 / 4.41 |

| First one wins, percent, before / after | 5 m | 15 m | 30 m | 60 m |
| --- | --- | --- | --- | --- |
| Tessel against Metronome | 48 / 47 | 47 / 49 | 48 / 59 | 46 / 52 |
| Longwatch against Tessel | 49 / 44 | 47 / 52 | 40 / 46 | 42 / 52 |
| Longwatch against Metronome | 47 / 43 | 45 / 49 | 40 / 50 | 41 / 57 |
| Maul against Tessel | 44 / 44 | 35 / 33 | 38 / 29 | 41 / 41 |
| Ripper against Tessel | 65 / 65 | 45 / 44 | 29 / 25 | 51 / 32 |
| Tessel jumping against walking | 28 / 32 | 46 / 30 | 47 / 16 | 38 / 12 |
| Tessel with hush against bare | 45 / 48 | 44 / 49 | 48 / 47 | 48 / 50 |
| Tessel with regulator against bare | 49 / 49 | 51 / 49 | 54 / 51 | 56 / 55 |
| Tessel with brake against bare | 49 / 49 | 50 / 50 | 49 / 50 | 51 / 49 |
| Tessel with everything against bare | 53 / 50 | 52 / 50 | 50 / 49 | 52 / 50 |

| Hit rate in the air, percent, before / after | 5 m | 15 m | 30 m | 60 m |
| --- | --- | --- | --- | --- |
| Tessel | 54 / 51 | 61 / 45 | 44 / 22 | 23 / 7 |
| Metronome | 56 / 58 | 62 / 49 | 45 / 27 | 26 / 10 |
| Longwatch | 74 / 45 | 71 / 14 | 58 / 5 | 38 / 1 |
| Maul | 72 / 74 | 66 / 62 | 49 / 44 | 28 / 20 |

| Rounds of ten | before | after |
| --- | --- | --- |
| lead changes | 4.72 | 4.87 |
| kills of the last | 4.29 | 4.05 |
| last has three kills | 0.84 | 0.85 |
| gap first to second | 3.46 | 3.63 |
| deaths without a chance | 0.12 | 0.11 |
| deaths within four seconds of returning | 0.18 | 0.17 |
| seconds between fights | 4.62 | 4.60 |
| length | 145.82 | 146.19 |

Ten aimed shots without pulling down, where the tenth goes at 15 m: Tessel 32 cm up and 10 cm right, Metronome 30 cm up and 10 cm left, Tessel with brake 23 and 5, with all four parts 21 and 4.

Rounds as a whole hardly change: who fights whom and where matters more there than the weapon.

## Tried and left

- Spawn places. One death in six comes within four seconds of coming back. More weight against places in view, and then places farther away as well (26 m instead of 18), did not change that in 240 rounds each. The town is small for ten. Fewer people, or a longer protection, would.
- The Ripper at 60 m won half its duels against the Tessel, because it followed people from 45 m. It now follows from 24 m.

## Larger, not done

- One death in nine comes within 0.35 s of the first hit from somebody the person never saw. A sign of where a shot came from before it kills would help more than any number here.
- The recoil goes back even when the hand has already pulled it down, so the view ends a little low. Other shooters take off what the hand has done. That changes how the page and the server agree on the view.
- The lab knows no slide. Once it is in, give the shooters one and look at close distances again.

## Traps

- A round counts as one sample for rates and shares. Counting every kill on its own made noise look certain.
- The scope's picture follows `aimTime`, so a change there is also a change of the picture (`src/view/scope.ts`).
- An older page that plays on a newer server predicts the old climb and is corrected with each snapshot while it fires. So the server and the page belong to one version, see `docs/online.md`.
