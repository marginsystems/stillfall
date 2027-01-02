# Badges, titles and boards

The overlay follows one idea: Meridian kept the time for a country, and everything that counts is a clock part or a split-flap board of the 1970s. Names come from `src/sim/awards.ts` and nowhere else.

## The badge (`src/view/badge`)

Every kill of the player shows a wrist-sized medal in real 3D: an enamel dial with Roman numerals (IIII for four), blued hands, a toothed ring and a struck emblem. It is modelled in code, so it costs no download.

| File                     | Job                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `forms.ts`               | Stamped, turned and toothed shapes. `stamp` fixes the winding of every outline, because a hole with the wrong winding opens a slit.        |
| `relief.ts`              | Turns a height function into a struck relief with darker hollows stored as vertex colours.                                                 |
| `skull.ts`, `emblems.ts` | One emblem for every `AwardId`.                                                                                                            |
| `metals.ts`, `studio.ts` | Brass, steel, ruby and enamel, lit by a small studio light box instead of the town, so that the badge looks the same indoors and outdoors. |
| `dial.ts`                | Dial, guilloche and halo textures.                                                                                                         |
| `motion.ts`              | All springs and the time line.                                                                                                             |
| `index.ts`               | Draws the badge into its own 4x multisampled target and lays it over the finished frame.                                                   |

The time line is shared with the kill sound in `src/audio`, so move both or neither:

| After the kill   | What happens                                                       |
| ---------------- | ------------------------------------------------------------------ |
| 0 ms             | the medal swings in                                                |
| 90 ms            | it locks flat                                                      |
| 150, 240, 330 ms | the toothed ring turns three clicks                                |
| 420 ms           | a ruby is pressed in, one for every kill of the chain, six at most |
| 1.95 s           | it turns away within a quarter of a second                         |

The knife has two emblems. `knife` is the skull with the dagger through the temple. `behind`, for a strike from behind, has the dagger come down from twelve inside a small dial, with one drop at six.

A new kill while a badge is up flips the emblem over and adds a ruby. From the fifth kill of a chain the dial turns from cream to black with gold numerals.

Traps:

- `warm` must run while the game loads. Without it the first kill would compile every badge shader in a single frame. With it that frame takes 18 ms against a median of 15 ms (M4 Max, 1920 x 1080, with a read back in every frame).
- The badge runs on real time, so it also moves in stopped time.
- In the bullet camera it stands at 80 percent of the width, so that it never covers the target. Outside it ends above the wrist clock.
- The ruby lights up with a deep red emissive colour. A brighter one turns pink after tone mapping.

## Split-flap boards (`src/view/hud`)

`flaps.ts` draws letters on flaps that fall with a short bounce and is used by the score and the clock, the kill feed (`feed.ts`), the titles (`plate.ts`) and the scoreboard (`standings.ts`). A flap always runs through a few other letters before it stops, and neighbours start a little later, so that no text changes in one frame. Names are cut to 9 letters, in the live match to 12 in the feed and 15 on the scoreboard.

The marker at the crosshair after a kill is a minute track with 12 ticks that turns by one tick.

`lab/badge.html` shows every emblem, the chain from one to seven, and each movement in steps: `node tools/bench.ts badge '' 1920x1200`.
