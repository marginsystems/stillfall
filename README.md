# Stillfall

[Play on Open Web Arcade](https://openwebarcade.com/games/stillfall)

[![Listed on Open Web Arcade](https://openwebarcade.com/badge.svg)](https://openwebarcade.com/games/stillfall)

A first-person shooter in the browser where you can stop time. Meridian is a sealed research town on a dry steppe that once kept the time for a whole country. At 7:42 one evening its reference clock broke, and the storm that was breaking overhead has stood still ever since. Every clock in town shows 7:42. One click drops you into a firefight that is already under way.

Rounds alternate between Meridian and [Blackbriar](docs/blackbriar.md). In the woods, follow the receiver dish for a fast fight, take the high crossing or use the trees to circle behind the other team. Watch for wolves on the trails. Their bites can hurt you, but they cannot finish you off.

![An explosion frozen in stopped time](cover.jpg)

## Play

Press Q and the world nearly stops. Rain hangs in the air, and you can see enemy rounds coming, step around them or shoot them out of the sky. Kills recharge it.

![Enemy rounds hanging in the air while time is held](docs/stillfall.jpg)

Every round is a simulated projectile. A long or precise kill plays a bullet camera that rides the round to its target, and a sniper headshot punches clean through. Line up two or three enemies and one round takes them all. A launcher throws saw blades that ricochet and cut through a line, and a toolbox supplies wrenches, hammers and a frying pan to hurl. Every enemy carries a running clock on the chest, and every kill stops one and earns a badge: Double Kill, Split Second, Time Bomb, Midnight. An announcer calls them out. Windows shatter and gas tanks explode. Partway through the match the Warden walks in, a heavy armoured soldier whose weak point is the pair of coolant tanks on its back. The first team to 40 kills wins.

You start as the Surveyor of 1974. Six more people from other years are caught in the same storm, and higher levels open them: an aviator of 1917, a diver of 1898, a night watchman, an astronaut, a plague surgeon of 1665 and an engineer who will not be born for another century. **Character** on the title screen shows them all.

| Input              | Action                                                                    |
| ------------------ | ------------------------------------------------------------------------- |
| W A S D            | Move                                                                      |
| Mouse              | Look                                                                      |
| Left button        | Fire. With the knife in hand: slash                                       |
| Right button or Z  | Aim. Z toggles, the right button holds. With the knife in hand: stab      |
| V or F             | Strike with the knife, whatever you hold                                  |
| Q                  | Stop time                                                                 |
| T                  | Full Stop: five kills in one life stop the whole map's clock (live match) |
| Shift              | Sprint, or hold your breath while scoped                                  |
| 1 to 6 or wheel    | Sniper rifle, automatic rifle, hand cannon, saw launcher, tools, knife    |
| R                  | Reload                                                                    |
| C                  | Crouch                                                                    |
| Space              | Jump, or skip the bullet camera                                           |
| Tab                | Scoreboard                                                                |
| Esc or P           | Pause                                                                     |
| M                  | Sound on or off                                                           |

**Change controls** on the title screen and in the pause menu rebinds any action and sets whether aiming holds or toggles.

Contains gun violence, blood and flashing lights.

## Run

```sh
npm ci
npm run dev
```

`npm run check` runs the type checks, lint, tests and the build. `npm run build` writes a static site to `dist/`. Add `?mute` to the address for silence and `?seed=N` for a fixed match.

## Inside

- The town is generated from code: eight buildings with furnished interiors, checked for floating props, blocked doors and unreachable spots. See [docs/world.md](docs/world.md).
- Bounce light, sky light and lamps are baked in Blender Cycles for every room. Directional light probes carry that light onto soldiers and weapons, and the sun and its shadows stay live.
- Puddles carry a live planar reflection, and your own body shows in it and casts a shadow. The renderer adds ambient occlusion, light shafts, automatic exposure and a filmic grade. See [docs/render.md](docs/render.md).
- Soldiers blend 60 clips, most of them generated with NVIDIA Kimodo, with both hands held on the weapon. See [docs/soldiers.md](docs/soldiers.md) and [docs/arms.md](docs/arms.md).
- Every character has coats and scarves that swing with each step, a walk, a gesture and a stand of their own, and surfaces that get wet in the rain. See [docs/cast.md](docs/cast.md).
- Rain, smoke, glass and bullet wakes all run on the slowed clock. See [docs/fx.md](docs/fx.md) and [docs/audio.md](docs/audio.md).
- Kill badges are real 3D clockwork, and the score, the kill feed and the titles are split-flap boards. See [docs/badges.md](docs/badges.md).
- The saw launcher and the thrown tools are built from NVIDIA SimReady models. See [docs/gadgets.md](docs/gadgets.md).
- The hills around the town carry roads, an observatory and a cable car. See [docs/hills.md](docs/hills.md).
- The rules are a deterministic simulation in `src/sim`. See [docs/notes.md](docs/notes.md) and [docs/contract.md](docs/contract.md).

The code is under the [MIT license](LICENSE). Assets keep the terms in [ASSETS.md](ASSETS.md).
