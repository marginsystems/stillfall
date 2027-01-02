# The online match

Everybody against everybody, all the time. A server runs the same rules as the offline game (`src/sim`) and is the only one who decides. The game in the browser predicts its own player and shows the others a moment late.

## Parts

| File | What it does |
| --- | --- |
| `src/sim/arena.ts` | the shared match: twelve places, bots fill it up to ten fighters or stay away, a round ends at 25 kills or after 240 s, the board stays for 8 s, then the next round begins with everybody in it |
| `src/sim/person.ts` | what belongs to one person: held time, charge, breath, points, chains. Offline the world itself is that person, so `w.charge` still reads the same |
| `src/sim/bubble.ts` | time held by one person slows a bubble around them instead of the whole world |
| `src/sim/fullstop.ts` | the Full Stop: counting the streak, calling it, when it begins and ends, and how slow it makes whom |
| `src/sim/past.ts` | where everybody was in the last quarter of a second, so that a shot counts where the shooter saw the target |
| `src/net/host.ts` | one match with its seats: takes orders, steps the match, writes snapshots. A server wraps it |
| `src/net/mirror.ts` | the match as one browser sees it. It looks like a `World`, so view and sound read it unchanged |
| `src/net/timeline.ts` | how far behind the others are shown |
| `src/net/link.ts` | the connection: ticket, join, rest, tries again after a loss |
| `src/net/scene.ts`, `news.ts`, `orders.ts`, `wire.ts` | the messages, in bytes |
| `src/net/messages.ts` | the messages in text: hello, roster, refusals, points, ranking |
| `src/sim/ladder.ts` | what is worth points and how many a level needs |
| `src/net/tail.ts` | what stands at the end of a picture: who stops the clock and from when to when |
| `src/net/halts.ts` | turns that into the moments the page shows and plays |

`src/net` may not import Three.js or the view. Node runs it as it is.

On the page:

| File | What it does |
| --- | --- |
| `src/game/arcade.ts` | asks the arcade for the address and the ticket, sends the score |
| `src/game/online.ts` | reaches for the match while the game still loads, joins, rests, and says after two seconds that nobody answered |
| `src/game/game.ts` | `join(mirror)` plays the copy of the live match in place of an own one |
| `src/game/progress.ts` | points and level of this browser, `levelNow()` |
| `src/game/offer.ts` | when a guest is asked to make an account |
| `src/view/hud/climb.ts` | level, way to the next one and the offer, drawn over the town |
| `src/ui/rise.ts`, `src/ui/ranks.ts` | the level on title, pause and result, and the ranking |
| `src/ui/live.ts` | the two lines beside the main button, and the buttons that only make sense while the match can be reached |
| `src/view/hud/race.ts` | the texts of the race: own place, the best of the others, who won, when to return |
| `src/view/hud/names.ts` | names over heads |
| `src/view/hud/standings.ts` | the scoreboard: two columns offline, one list online |
| `src/view/hud/fullstop.ts` | the five marks of the streak, "Full Stop ready" with its key, the time left |
| `src/view/fx/wave.ts` | the wave that runs through the town from whoever stops the clock, and back |
| `src/view/fx/bubbles.ts` | the border of held time |

## From the title to the town

The page reaches for the match as soon as its script runs, side by side with loading. Without a ticket (another site, an old arcade page, a phone) nothing happens and the main button starts the match against bots, as before.

The main button joins. `online.enter` answers as soon as the own person stands in the town, at the latest after two seconds. Without an answer the same press ends in a match against bots and a line says so. When the match can be reached later, the game offers it: key J, and a quiet button on the pause and result screens.

Opening the menu or hiding the tab rests: the town goes on, the person leaves it after three calm seconds and keeps the place and the score. "Resume" joins again. With a lost line it shows the town and keeps trying, like a line that breaks in the middle of a fight; it never swaps the match for bots. The copy keeps stepping behind the menu, so nothing has to catch up.

Whoever joins while the board is up has no body until the next round starts. The server gives them a place to look from, and the page counts that as having joined.

A broken line is mended by `link.ts` in the background. The overlay says so, and after twelve seconds the page goes back to the title. Two refusals are final: another version (the page is older than the server) and the same account in a second window.

Names show only with a clear line of sight (`sees`, asked eight times a second), within 30 m, or up to 90 m near the middle of the picture. They never pass through a wall.

To try it: run a match server on your computer that accepts test tickets, and open the built game with `?server=ws://127.0.0.1:8834/v1/stillfall&as=Ana`. The address works on localhost only. `node tools/duel.ts local ws://127.0.0.1:8834/v1/stillfall` lets two muted browsers join, fight, fall, return, pause and come back, and puts the pictures into `shots/duel`.

## Rules that differ from the offline match

- `a.side` says who can hurt whom. Offline it is the team, online everybody is their own side.
- Held time reaches 9 m. Others inside walk, aim and reload at 0.35 of their pace, rounds and thrown things fly at 0.03. Whoever holds time is not slowed by it, and neither are their own rounds. A full charge lasts 4 s instead of 6.
- The bubble goes with its holder. A bubble that stays where it was set was tried in January 2027, 16 rounds against bots each: 915 kills and 7 deaths with the one that follows, 923 and 4 with the one that stays, 930 and 4 without holding time at all. On average 0.04 to 0.11 bots stood inside it, so bots cannot settle the question, people can.
- No bullet camera, no boss. A living player always keeps their view.
- Whoever arrives looks towards the nearest opponent if the view there is open for 8 m, otherwise along the open way closest to it (`openView` in `src/sim/arena.ts`). Four of the 77 places have no open way at all. People are not put there, bots are.
- People come back where few can look at them. `quietSpawn` takes up to 40 points from a place for the share of the spots in the town that have a clear line to it within 80 m, and 20 points if it is among the last 20 places where a person came back, so that the same few places are not used over and over. Over six hours with five people who play like `pilot.ts`, 6.7 percent fell again within 3 s, before it was 9.2 percent. With ten people it was 16.1 percent instead of 20.4, over three hours. `node tools/returns.ts 60 5 5` counts it.
- A person who rests (menu open, tab hidden) leaves the town after 3 s without being hurt, and comes back at a quiet place.
- At the end of a round everything eases to a standstill behind the board.
- `rules.crowd` is the number of fighters that bots fill a match up to: ten, or none for friends who want to be among themselves. It can change while a match runs. Bots then go when they are down or when nobody sees them, and come back at once.
- With fewer than two fighters the clock of the round stands still and being alive earns nothing (`waits` in `src/sim/arena.ts`). With bots that never happens.

## Points, levels and the ranking

An award is worth its points, a hit a tenth of its damage, a second alive in a running round one point, or two until level 2 is reached (`lasting` in `src/sim/ladder.ts`). Level 2 needs 50 points, which is the first kill or 25 s alive, level 3 needs 250, level 4 needs 650, and every level takes longer than the one before.

The double second came from the live match of January 3, 2027: of 22 people who left within a minute, 16 were still at level 1, and newcomers had 1.9 falls a minute in their first half minute. With one point a second they missed level 2 by a few seconds.

Online the server alone counts, and it keeps the points under the name in the ticket. Against bots the page counts for itself and stops one point short of level 4 (`SOLO_MOST`). `join` states that number, and the server raises what it has kept to it, never above `SOLO_MOST` and never twice. So a changed page can give itself level 3 and nothing more.

| Text | Direction | Meaning |
| --- | --- | --- |
| `{"t":"join","solo":412}` | up | a place in the match, with the points from matches against bots. Also carries `outfit` and `look`, see below |
| `{"t":"ranking"}` | up | may I see the best |
| `{"t":"account","ticket":"..."}` | up | somebody signed in during the match. Place and points move to the account |
| `{"t":"me","points":412,"guest":true}` | down | what the server has kept. Comes after `welcome` and whenever that changes other than by playing |
| `{"t":"progress","points":498}` | down | at most once a second, at once on a new level |
| `{"t":"ranking","list":[["Ana",2310,31,12,1]],"mine":null,"of":83}` | down | name, points, kills, deaths, place. Twenty rows at most, and the own row wherever it stands |

The offer to make an account comes up on the death screen after a new level, at most every two and a half minutes, and never holds up the return. `OWA.account.signup()` has to run inside the key press, otherwise the browser blocks the new tab. Pages without `OWA.account` offer nothing.

## Fitted weapons

The page says what it would like to carry, the server decides, and only its answer counts.

| Text | Direction | Meaning |
| --- | --- | --- |
| `{"t":"join","outfit":{"carbine":{"optic":"meridian"}},"rifle":"repeater"}` | up | the choice, together with the wish for a place |
| `{"t":"wear","outfit":{},"rifle":"carbine"}` | up | the choice has changed |
| `{"t":"wear","outfit":{"carbine":{"optic":"meridian"}},"rifle":"carbine"}` | down | what the person carries from now on. Comes after every `join` and with every change |

- `host.ts` keeps the wish of every seat and grants what the level of its points allows (`granted`). A part or a rifle above the level waits, so the level-up that earns it also brings it.
- A change counts at once while the person is down, out of the town or looking at the board. Otherwise it waits until they neither fire, aim, reload nor work the bolt, so no shot is lost.
- The answer dresses the own person in `mirror.ts`. Page and server then read the same numbers from `specOf`, and the prediction notices nothing.
- A server that answers nothing leaves the plain weapons, and so does every new connection until the answer is there.
- `rifle` is the one in slot 2. Without the field, or with anything that is not a rifle, it is the Tessel, so old pages and old servers need nothing.
- A silenced shot has bit 4 set in its weapon byte. A page that does not know it hears a carbine.

## Who somebody came as

People see each other as the characters they chose (`docs/cast.md`). Bots stay custodians with a clock on the chest, so a look is enough to tell who is a person.

- `{"t":"join","look":"diver"}` goes up with the wish for a place, and the eighth entry of a row in the roster (`who`) comes down for everybody: `[3,"Ana",1,4,1,900,6,"diver"]`. It is left out for the Surveyor and for bots.
- `host.ts` keeps the wish of every seat and names the character the level of its points allows (`wornAt`). A character above the level waits, so the level-up that opens it also brings it.
- A person without a character in the row, or with one the page has never heard of, is drawn as the Surveyor. So an old server and a newer one both do no harm.
- A character changes nothing in the rules, and nothing in the picture of the match but the roster.
- The body is fetched when the first person wears it, about 2 MB. Until it is there they wear the Surveyor's suit. The pictures stay at half size in a match. The shader is built while the game loads (`patternOf` in `worn.ts`), because building it in the middle of a fight would stop the picture.
- Nobody but the custodians carries a clock on the chest, but when the player takes a person down, clockwork still bursts out of the coat (`regulator` in `soldiers/index.ts`).

## Friends

People who hold the same code play in the same match. The code is in the link somebody sent them. The server knows which codes there are, who made them and who is with them.

| Text | Direction | Meaning |
| --- | --- | --- |
| `{"t":"friends","code":"k7m3p9qx","make":true,"fill":"bots"}` | up | make this code. The page picks it (`createCode` in `messages.ts`), so that it can copy the link in the same press |
| `{"t":"friends","code":"k7m3p9qx"}` | up | whose match is it, and who is there? From then on the server says when that changes |
| `{"t":"friends","code":"k7m3p9qx","fill":"nobody"}` | up | who fills the free places from now on. Only whoever made the code is obeyed |
| `{"t":"friends"}` | up | no longer with them. This gives up the place in their match |
| `{"t":"join","code":"k7m3p9qx"}` | up | a place in the match of these friends. Without a code it is a place in the open match |
| `{"t":"friends","code":"k7m3p9qx","of":"Ana","own":false,"here":["Ana"],"coming":["Ben"],"full":false,"fill":"bots"}` | down | who made the code, who has a place, who has the link open without one, whether the match is full, and who fills it |
| `{"t":"friends","code":"k7m3p9qx","gone":true}` | down | nobody has made this code, or it has ended |

- `welcome` says `"friends":true` when the server knows codes. Without that a page offers nothing of this, so an older server does no harm. An older page sends no code and always gets into the open match.
- `fill` is `bots`, `anyone` (bots, and strangers take their places) or `nobody` (only friends, no bots).
- `here` and `coming` leave out the person who is told, bots and strangers.
- A full match does not end the connection. The page hears `full` and can ask for the open match.
- A code is eight of 32 letters and digits, 40 bits, without 0, 1, l and o, which are easy to mix up. Whoever has it can come in, so it is random and never in a log.

## The Full Stop

Five kills in one life earn a stop of the whole map for 3 s, ten kills one for 5 s, and so on with every fifth and tenth kill after that. It stays until it is used (key T) or its owner falls. Offline the fifth kill only fills the charge of held time.

- The server answers the key with two steps: the stop begins 48 steps (0.8 s) later and ends 180 or 300 steps after that. Everybody hears the bell and reads the name in between.
- Everybody but the owner then walks, aims, reloads, heals and loses their shield at 0.15 of their pace. Their rounds and throws fly at 0.004, a carbine round moves about 2 m in a second. The round clock and the barrels about to blow wait too. The owner and the owner's rounds are as fast as ever.
- It sets in over the 15 steps after the beginning and lets go over the 18 steps after the end.
- Held time protects: inside the own bubble a person keeps their pace, and their rounds do until they leave it.
- When the owner falls, the clock runs again 15 steps later. That quarter of a second is the time the pages need to hear of it before it happens, so nobody is corrected. A stop further away than that is called off.
- One stop at a time. Bots earn them like everybody, but only one bot in a round uses it, and only with somebody in sight while a person is alive.

A page predicts its own player exactly through a stop, because the server does not count in steps of the match but in orders of each person (`stall`): the numbers go down by one with every order served, here and there. They are tied to the match again only when a person's line has fallen more than 12 steps behind.

## Messages

Orders go up 30 times a second, two steps in each: 11 bytes and 6 for every step. A change of weapon and a strike with the knife share one number in the mixed byte: 0 to 5 is a slot, 6 is a strike (`STRIKE` in `orders.ts`). A step with both is a strike. The browser predicts with the rounded angles it sends, otherwise every step would be corrected.

A strike is predicted like a step: the browser runs `melee.ts` for its own player, so the arm moves and the lunge starts at once. The server sends `strike` when somebody swings and `cut` when a blade meets something. A cut of one's own on a wall is dropped, the browser has shown it already. A cut of one's own on a body is the server's word and is shown as soon as it arrives. A `hit` that carries the blade bit shows no second impact.

Every living fighter carries one more byte: which blow, and how far it is, in 31 steps. So a page that joins in the middle of a strike sees the arm where it is.

Own rounds and own throws fly on the prediction alone. The server's word on where an own throw bounced is dropped, because both play the same bounce in the same town, and two of them would be seen and heard. Whom they hit is the server's word.

Snapshots come down 30 times a second: the own state in full, everybody else in about 17 bytes, and the events since the last one. Events of the own player and hits by them are shown at once, all others when the picture of the others has reached that step. Broken panes and barrels are also in every snapshot as bits, so a lost event cannot leave one wrong for good.

A server must refuse a batch that `readOrders` or the queue refuses. The queue gives one step for every step of the match and saves up at most 15, so sending more buys no speed.

At most 30 steps wait in the queue. When a stalled line delivers more at once, only what can be served at once is kept, 15 steps. The oldest ones are dropped and still count as seen. That is on purpose: the browser removes every seen step from its list and replays the others on top of the state that came with the count. Steps that never happened on the server must leave that list too, or the browser would replay them for ever. The own position then eases over by what the dropped steps would have moved it.

What waits in the queue makes every shot late by as much. One order comes in and one goes out on each step, so without help a queue never gets shorter again, and a clock that runs 0.05 percent fast adds two orders a minute. So the queue looks at the fewest orders that waited within two seconds (`WATCH` in `queue.ts`). That many were never needed, and it gives up one of them every eight steps. It picks only orders that change nothing: no press, the trigger and the sights as in the next one. The player is moved by one step at most, which nobody sees.

When something stalls:

- No word from the match for half a second: the own player waits where they stand (`SILENT` in `mirror.ts`). The page would otherwise walk on alone and be taken back by up to 31 m.
- A picture of the others is late: they go on the way they went between the last two pictures, for eight steps at most and never into a wall (`onward`). This bridges the slowest pictures, so `timeline.ts` waits for 82 of 100 and not for all.
- The page was away: what lasts is played when it returns, which is falls, points, chains and broken glass. Sounds, sparks and steps older than half a second are left out. Before that, up to 71 of them played in one picture.
- Falls are told before the others are placed. A lost picture brings its news together with the next one, and by then the person who fell may be back. The other way round they stayed undrawn until they fell again.

Two rounds that meet in held time count when the match says so (`noClash` in the copy). The page shows the others a moment late, so it saw meetings that never were and promised points for them.

A page can be older than the server, because people keep it open. So the server may send more than a page knows, in these places and nowhere else:

- texts with another `t`, more fields in a text or in a row of the roster
- events of a new kind, more bytes at the end of an event, a cause of death or a weapon the page has never heard of. Every event carries its length, so the page skips what it cannot read. An unknown cause counts as a blast, an unknown gun in somebody's hands looks like the carbine.
- more bytes at the end of the own state, which carries its length too
- more bytes behind every living fighter. Their number stands once in front of the list (`LATER` in `scene.ts`).
- more bytes at the end of the whole picture. They come in parts, each with a kind, its length and its content (`tail.ts`). Kind 1 is the Full Stop; a page skips every kind it does not know.
- the upper four bits of a weapon in a shot and in the own weapons, and an explosion at no barrel (255)

The knife came this way, without a new `PROTOCOL`: two events at the end of the list, a cause of death, one byte behind every fighter and six at the end of the own state. A page from before it plays on against people with a knife. It sees them walk up with what looks like a carbine and does not see the swing. An event that names the knife costs such a page that one event, never the picture. Its own player cannot end up with a knife it does not know: it sends no slot 5, and the old wheel (`swap` in an order) goes round the first five slots only. A page with the knife turns its wheel into the slot it wants (`orders` in `src/game/carry.ts`). The other way round does not work: a server from before the knife refuses a batch with slot 5 or a strike. So the server goes first.

The slide came the same way: `low` as the second byte behind every fighter and 13 bytes at the end of the own state. See `docs/slide.md` for what a page from before it feels.

Everything else needs a new `PROTOCOL`, and then the title says "New version, reload the page" and Deploy starts a match against bots.

A page can also be newer than the server. It may send texts with another `t` and more fields in a text, and the server leaves out what it does not know. Orders are read strictly: one bit or weapon number too many closes the line. So a server that knows a new order goes live before the page that sends it.

The key of the Full Stop is the upper bit of the number of steps in an order. A page sets it only after the server said that a stop is ready, so a server that knows none never sees it.

## Measured (January 2027, `tools/net-lines.ts`)

Three players who aim and shoot for two minutes among seven bots, each line twice with two seeds. Everything but the first four rows runs over the 40 ms line.

| Line or page | Corrections a minute | Own position off, 99 of 100 steps | Largest jump | Others shown behind by, steps | Hits refused before | Hits refused now |
| --- | --- | --- | --- | --- | --- | --- |
| 30 ms, 4 ms jitter | 0.8 and 1.7 | 0.00 m | 0.3 m | 4.0 | 2 % and 1 % | 4 % and 3 % |
| 40 ms, 6 ms jitter, 60 pictures a second | 9.3 and 4.0 | 0.02 and 0.00 m | 0.2 and 0.0 m | 4.0 | 5 % and 6 % | 1 % and 2 % |
| 120 ms, 20 ms jitter, 2 percent loss | 0.5 and 5.8 | 0.00 and 0.01 m | 0.0 and 0.2 m | 7.8 and 8.1 | 18 % and 24 % | 14 % |
| 250 ms, 60 ms jitter, 5 percent loss | 8.0 and 4.5 | 0.02 and 0.01 m | 0.1 m | 17.1 and 17.2 | 71 % and 62 % | 53 % and 51 % |
| stands still for 1 s, every 40 s | 10.5 and 4.7 | 0.03 and 0.01 m | 1.6 and 2.0 m | 4.9 | 40 % and 37 % | 3 % and 2 % |
| stands still for 3 s, every 40 s | 3.7 and 4.8 | 0.01 m | 0.5 and 0.7 m | 4.9 | 48 % and 38 % | 6 % and 9 % |
| stands still for 8 s, every 40 s | 3.8 and 7.8 | 0.01 and 0.02 m | 0.4 and 0.7 m | 4.9 | 54 % and 58 % | 10 % and 11 % |
| from 40 to 400 ms and back within a minute | 3.7 and 3.3 | 0.01 and 0.00 m | 0.1 and 0.3 m | 11.6 | 38 % and 35 % | 30 % and 34 % |
| 20 pictures a second | 10.7 and 7.2 | 0.01 m | 0.3 and 0.2 m | 6.0 | 8 % and 4 % | 6 % and 5 % |
| 30 pictures a second | 0.7 and 2.5 | 0.00 m | 0.3 and 0.0 m | 4.0 | 2 % and 3 % | 3 % |
| 144 pictures a second | 3.8 and 2.2 | 0.00 m | 0.3 and 0.1 m | 4.0 | 1 % and 6 % | 1 % and 3 % |
| a tab that sleeps for 5 s, every 40 s | 4.0 and 2.2 | 0.00 m | 0.0 m | 5.1 | 3 % and 9 % | 2 % and 5 % |
| a clock 0.05 percent too fast, 20 minutes | 5.9 and 5.4 | 0.01 m | 0.7 and 0.5 m | 4.3 | 21 % and 17 % | 5 % and 4 % |
| a clock 0.05 percent too slow, 20 minutes | 4.4 and 5.6 | 0.00 and 0.01 m | 0.5 and 0.6 m | 4.4 | 4 % and 6 % | 4 % and 3 % |

- A hit is refused when the page saw an own round strike somebody and the host gave nothing for it. Rounds that met another round in held time are left out, that is a rule. `tools/net-witness.ts` follows every own round on both sides by the number of its order and names the reason: the target stood elsewhere, had already fallen, had a shield, or the shot was never fired because the shooter had fallen.
- "Before" is the state of January 2, 2027. The worst number came from orders that stayed in the queue for good after one pause, or after minutes with a clock that runs fast (see Messages). Each of them then counted a quarter of a second late.
- At 250 ms with 5 percent loss a shot reaches the match about 30 steps after the moment the shooter saw. The match looks back 15 (`FARTHEST` in `past.ts`), so half of the hits are still refused. That limit protects the people who are shot at. It is a rule, and nothing on the page can mend it.
- The page reads its messages right before it draws, as a busy one does. So 20 pictures a second show the others two steps later than 60.
- `link.ts` gives up after 7 s of silence and dials again. The row with 8 s leaves that out and shows host and copy alone.
- All of this ran in Node on one computer. What the line between real players and the live server does has to be measured there.

9 kB a second down and 0.7 kB up for each player. One step of the match takes 0.03 to 0.06 ms with ten fighters.

Loss on a WebSocket never skips a message. It holds back everything behind it, so the rig adds one more round trip and 60 ms to a lost message and keeps the order.

## An hour with people coming and going

`node tools/net-hour.ts 60 1` plays an hour of the match with fifteen people: three with a whole page on a line of 80 ms with 30 ms of jitter and 1 percent loss, twelve who press keys at random. They join, rest, come back, leave and lose their line by chance. `tools/net-watch.ts` checks after every step:

- every number in the match and on the pages is finite
- nobody has a wall in the middle of the body, is below the ground or outside the town, or moves more than 0.6 m in one step
- kills and deaths agree with the events told, and begin at nothing in every round
- every person has one seat and one number, and at least ten fight
- a round ends at 25 kills or 240 s, its board stays for 8 s, and everybody is there when the next one begins
- a page is in the same round as the match and shows everybody who lives
- no list on either side is longer in the last third of the hour than in the first (`kept` in `mirror.ts` counts what the page remembers)

`test/net-crowd.test.ts` plays 40 s of it around the end of a round.

## Odd input

`node tools/net-odd.ts 100000 1` takes real orders, pictures and texts, cuts them, makes them longer and spoils bytes in them, and adds pure noise. `test/net-junk.test.ts` does the same with 2,000 of each.

- `readOrders`, `readSnapshot`, `readText`, `readKit` and `readOutfit` threw on none of it. They answered with nothing, or with the parts they know. Every list in an order or a picture is counted in one byte, and a text gives no more than it holds, so no message asks for much memory.
- `readNews` and `readTail` read from the middle of a picture. When the picture ends too early they throw a `RangeError`, and `readSnapshot` turns it into "no picture". One that is cut is refused whole. Nothing else may come out of them.
- An order with a bit, a weapon or a number of steps that does not exist is refused, and so is one that looks beyond straight up or down. No page sends any of these.
- A spoiled picture that can still be read must not stop the page either, so the tool gives each one to a mirror.

## Traps

- The mirror has no `person` on its own player. The world is that person, as offline.
- The id of another fighter changes with every life (`id + life * 256`), so the view never blends a fallen soldier into the next one.
- `w.slip` is the gap a correction left. The camera adds it and lets it fade, the rules never see it.
