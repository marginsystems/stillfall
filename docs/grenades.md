# Grenades: frag, flashbang and smoke

G throws the frag, E the second kind, a tap on B changes the second kind (`frag`, `second` and `change` in `src/binds.ts`). Holding the key keeps the grenade in the hand and shows its way, letting go throws it. Each life has one frag and two of the second kind.

## Rules

Every number is a named constant at the top of `src/sim/grenades.ts` or `src/sim/smoke.ts`.

| Grenade   | Fuse from the throw | What it does                                                                                             |
| --------- | ------------------- | -------------------------------------------------------------------------------------------------------- |
| frag      | 3 s                 | kills within 3.5 m, hurts to 7 m. A wall in between protects, a head or a foot that looks out takes 60 % |
| flashbang | 1.5 s               | blinds for 1 to 3 s by distance and by how directly it is looked at, the thrower too                     |
| smoke     | 1.8 s               | a cloud of about 4.5 m for 12 s that grows, drifts and thins out                                         |

- Comrades take no harm from a frag and no light from a flashbang. The thrower does.
- A tap is enough: the ring is pulled to the end (`PULL`), then the arm swings and lets go (`RELEASE`), and the gun is back after `RECOVER`.
- Held time and Full Stop hold a grenade in the air as they hold rounds, and its fuse with it. A shot at a frag sets it off, and it then counts for whoever shot. In held time it is an easier target (`HUNG_AT`).
- Smoke is 24 balls of haze with a fixed place in the cloud. `haze` adds up how much of it lies on a line, and `veiled` says when nobody sees through. Fighters use it, and so do the names over heads. From the seventh cloud on the oldest ones thin out early, and there are never more than `CLOUD_ROOM`, which is also what the view can draw. That is far more than two sides can throw before the old ones are gone, so no cloud vanishes while it is thick.

## Picture

| File                        | Role                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `tools/gadgets/grenades.py` | builds the three models and the ring: `public/gadgets/grenades.glb`                                   |
| `src/view/gadgets/lob.ts`   | both hands: the ring, the swing, the open hand                                                        |
| `src/view/gadgets/balls.ts` | the grenades in the air and on the ground                                                             |
| `src/view/fx/clouds.ts`     | the smoke. It draws the same 24 balls the rules use, so what hides a fighter on the screen hides them |
| `src/view/fx/depth.ts`      | a copy of the depth, so that the smoke fades towards a wall instead of ending at it                   |
| `src/view/fx/lobs.ts`       | the burst of the flashbang, the way of the throw, the ring around a hanging grenade                   |
| `src/view/hud/pouch.ts`     | what is carried, the mark of a dangerous frag, and the white                                          |
| `src/game/lobs.ts`          | brings them together, called from `src/game/present.ts`                                               |
| `src/audio/lobs.ts`         | which sounds make up a pull, a throw, a bounce and a burst                                            |
| `src/game/throws.ts`        | staged throws: `lob-frag`, `lob-tap`, `lob-hung`, `lob-flash`, `lob-smoke`, `lob-inside`, `lob-cover`               |

- The balls of a cloud are not sorted. Each adds its depth of haze with a smooth weight, so no ball ever jumps in front of another.
- The white comes up within two frames and only fades from there. There is no second flash and no flicker.
