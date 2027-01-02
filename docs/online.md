# The online match

Everybody against everybody, all the time. A server runs the same rules as the offline game (`src/sim`) and is the only one who decides. The game in the browser predicts its own player and shows the others a moment late.

## Parts

| File | What it does |
| --- | --- |
| `src/sim/arena.ts` | the shared match: twelve places, bots fill it up to ten fighters, a round ends at 25 kills or after 240 s, the board stays for 8 s, then the next round begins with everybody in it |
| `src/sim/person.ts` | what belongs to one person: held time, charge, breath, points, chains. Offline the world itself is that person, so `w.charge` still reads the same |
| `src/sim/bubble.ts` | time held by one person slows a bubble around them instead of the whole world |
| `src/sim/past.ts` | where everybody was in the last quarter of a second, so that a shot counts where the shooter saw the target |
| `src/net/host.ts` | one match with its seats: takes orders, steps the match, writes snapshots. A server wraps it |
| `src/net/mirror.ts` | the match as one browser sees it. It looks like a `World`, so view and sound read it unchanged |
| `src/net/timeline.ts` | how far behind the others are shown |
| `src/net/link.ts` | the connection: ticket, join, rest, tries again after a loss |
| `src/net/scene.ts`, `news.ts`, `orders.ts`, `wire.ts` | the messages, in bytes |
| `src/net/messages.ts` | the messages in text: hello, roster, refusals |

`src/net` may not import Three.js or the view. Node runs it as it is.

## Rules that differ from the offline match

- `a.side` says who can hurt whom. Offline it is the team, online everybody is their own side.
- Held time reaches 9 m. Others inside walk, aim and reload at 0.35 of their pace, rounds and thrown things fly at 0.03. Whoever holds time is not slowed by it, and neither are their own rounds. A full charge lasts 4 s instead of 6.
- No bullet camera, no boss. A living player always keeps their view.
- A person who rests (menu open, tab hidden) leaves the town after 3 s without being hurt, and comes back at a quiet place.
- At the end of a round everything eases to a standstill behind the board.

## Messages

Orders go up 30 times a second, two steps in each: 11 bytes and 6 for every step. The browser predicts with the rounded angles it sends, otherwise every step would be corrected.

Own rounds and own throws fly on the prediction alone. The server's word on where an own throw bounced is dropped, because both play the same bounce in the same town, and two of them would be seen and heard. Whom they hit is the server's word.

Snapshots come down 30 times a second: the own state in full, everybody else in about 17 bytes, and the events since the last one. Events of the own player and hits by them are shown at once, all others when the picture of the others has reached that step. Broken panes and barrels are also in every snapshot as bits, so a lost event cannot leave one wrong for good.

A server must refuse a batch that `readOrders` or the queue refuses. The queue gives one step for every step of the match and saves up at most 15, so sending more buys no speed.

At most 30 steps wait in the queue. When a stalled line delivers more at once, the oldest ones are dropped and still count as seen. That is on purpose: the browser removes every seen step from its list and replays the others on top of the state that came with the count. Steps that never happened on the server must leave that list too, or the browser would replay them for ever. The own position then eases over by what the dropped steps would have moved it.

## Measured (January 2027, `test/net-online.test.ts` and `tools/net-rig.ts`)

| Line | Corrections a minute | Own position off, 99 of 100 steps | Others shown behind by |
| --- | --- | --- | --- |
| close by | 1 to 5 | under 0.01 m | 4 steps |
| 120 ms, 20 ms jitter, 2 percent loss | 0 to 2 | under 0.01 m | 11 steps |

9 kB a second down and 0.7 kB up for each player. One step of the match takes 0.03 to 0.06 ms with ten fighters.

Loss on a WebSocket never skips a message. It holds back everything behind it, so the rig adds one more round trip and 60 ms to a lost message and keeps the order.

## Traps

- The mirror has no `person` on its own player. The world is that person, as offline.
- The id of another fighter changes with every life (`id + life * 256`), so the view never blends a fallen soldier into the next one.
- `w.slip` is the gap a correction left. The camera adds it and lets it fade, the rules never see it.
