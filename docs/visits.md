# What a visit reports

`src/game/report.ts` counts one visit and hands it to the page around the game every four seconds, and at once when a step is reached for the first time or the screen changes. Open Web Arcade keeps the latest one and shows the sums in its admin. Whole numbers and fixed ids only: never a name, a place on the map or a key. Nothing is sent outside a frame or from `debug`, `film` and `autoplay` runs.

The message names no target address: the page around the game is `openwebarcade.com` or the game's own subdomain, and a sandboxed frame cannot tell which. The arcade lets only those two embed a build (`frame-ancestors`), and there is nothing personal in the numbers.

| Field | What it holds |
| --- | --- |
| `s`, `at` | Seconds the page was open and in sight, and the screen now. `light` is the title on a touch screen. The character screen counts as `title` |
| `steps` | Seconds until the early Deploy on the loading clock, the end of loading, a match, the first step, kill and death, a finished round and the live match |
| `t` | Seconds on the title and menus, against bots, in the live match |
| `w` | For each weapon: seconds in the hands of a living player, shots, hits, kills |
| `n` | Deaths, rounds, time bubbles, own Full Stops that began, `lead` (seconds from the early Deploy to the match, when it was not taken back), level and points at both ends, the sign-up offer, the frame rate of the middle second, the quality step in percent |
| `p` | The parts on each weapon |

A hit does not say which weapon it came from, so it counts for the one fired last. A kill names its weapon. Explosions count as `blast`.

A visit without the step `ready` ended on the loading clock. During loading the page gets a report every second, so its last seconds are exact.

Level and points come from `src/game/progress.ts`. What the match server already knew is moved into the start of the visit, so the difference is what the visit earned. `visit.wear(outfit)` is for the parts a player chose. A new weapon id needs nothing. A new counter in `n` has to be added in the arcade first (`src/site/stillfall.ts`), which drops what it does not know.
