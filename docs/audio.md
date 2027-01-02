# Audio

`src/audio/index.ts` exports `loadSound` for the live game and `renderTape` for trailers. Both drive the same `Engine` (`src/audio/engine.ts`) on a `BaseAudioContext`. Every engine call takes an explicit time, so a tape rendered offline at 48 kHz stereo matches what the live game plays.

Every kill is a clock striking. The sounds are precision mechanics, real bells and heavy brass. Nothing in the kill, the stopped time, the announcer's entrance or the match sounds is a synthesiser sweep or a cinematic riser.

## Layout

| File                                                    | Role                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `src/audio/index.ts`                                    | Live wrapper with mute and error guards, offline tape renderer                                      |
| `src/audio/engine.ts`                                   | Turns cues and ear updates into layered sounds, stopped time, ambience, heartbeat, thunder          |
| `src/audio/announcer.ts`                                | Voice queue: which line to say, priorities, preemption, rate limits                                 |
| `src/audio/chain.ts`                                    | Which layers a kill plays, the chime, the feats and the envelope of the hype bed                    |
| `src/audio/spree.ts`                                    | Plays kills, the hype bed and the announcer on the mixer                                            |
| `src/audio/gadgets.ts`                                  | Chooses the sounds of the saw launcher and the thrown tools                                         |
| `src/audio/mixer.ts`                                    | Buses, voices, voice limiting, reverb, ducking, master chain                                        |
| `src/audio/mix.ts`                                      | The mix: level, voice limits, distance and reverb send of every sound, reload timing                |
| `src/audio/space.ts`                                    | Panning, distance falloff, air absorption, travel delay, bullet time curves, joining of quiet spans |
| `src/audio/rooms.ts`                                    | Generated impulse responses and the output ceiling curve                                            |
| `src/audio/bank.ts`                                     | Loads and decodes `public/audio/`                                                                   |
| `tools/audio/*.py`                                      | Offline baker that builds the bank                                                                  |
| `tools/audio/clock.py`                                  | Strike, badge mechanics, bells, drum, brass, feats, hit ticks                                       |
| `tools/audio/still.py`                                  | Stopping, holding and releasing time                                                                |
| `tools/audio/match.py`                                  | Match start, victory, defeat, the Warden's arrival, streak, split flaps                             |
| `tools/audio/hype.py`, `gadgets.py`, `voice.py`         | Hype bed, gadgets, announcer processing                                                             |
| `tools/audio/knife.py`                                  | Draw, swing and every surface the blade can meet                                                    |
| `tools/audio/skid.py`                                   | A body sliding over dry stone and through water, made from noise                                    |
| `tools/audio/generate.py`, `prompts.json`, `lines.json` | Generates effects and announcer takes with ElevenLabs                                               |
| `tools/audio/screen.py`, `gen.py`                       | Screens generated takes and layers the good ones into the bank                                      |
| `tools/audio/check.ts`, `src/lab/audio.ts`              | Renders every cue in headless Chromium and measures it                                              |

## Bank

All sounds are baked ahead of time into 11 MP3 files plus `bank.json` (10.4 MB, 484 takes of 187 sounds). Each entry is `[file, start, length, loudness, mark]`. `loudness` is the K-weighted level of the loudest 200 ms (the average for loops), and the mixer scales each take to the target in `mix.ts`. Rebalancing needs no rebake. `mark` is the time of the loudest click in a mechanism sound, used to land it on its moment in a reload. For announcer lines (`vo.*`) it is the length of the speech without the tail.

Each file starts with a 20 ms sync burst at 0.25 s. The loader finds it and shifts every offset, which cancels decoder delay differences between browsers. Loops carry 0.25 s of wrapped audio on both sides.

To rebuild on a Linux machine: `bash tools/audio/setup.sh && /tmp/audio-env/bin/python tools/audio/fetch.py && /tmp/audio-env/bin/python tools/audio/bake.py`. Sources are cached in `/tmp/stillfall-audio`. `tools/audio/used.txt` lists every recording that ended up in the bank. `AUDIO_OUT` sends a trial bake elsewhere.

`rifle.mp3` (0.21 MB) holds every sound of the C-16 Metronome: shots, distance, echo, draw and reload. Its shot is shorter and higher than the one of the Tessel, with a dry echo of 1.3 s, and it is built from the recordings that were already in the bank. `AUDIO_ONLY=rifle` rebakes it alone.

`AUDIO_ONLY=clock,hype,knife,voice` rebakes only those files inside an existing bank, in about 30 s, and needs no downloaded recordings. `clock.mp3` holds every sound of the theme, so work on the theme never touches the guns. The price: the older versions of sounds that moved to `clock.mp3` still sit unused inside `wide.mp3`, `world.mp3`, `air.mp3`, `hype.mp3` and `kit.mp3`, about 0.55 MB in all. The next full bake drops them.

## Generated takes

`tools/audio/generate.py` reads `ELEVENLABS_API_KEY` from the environment, writes to `GEN_DIR` or `gen/`, skips takes that already exist and stops at 450 s of effects and 6000 characters of speech. Names as arguments limit it to those takes. Raw takes stay outside the repository. The baker looks for them in `GEN_DIR` or `gen/`. Without them the older effects fall back to synthesised recipes, but `clock.py`, `still.py` and `match.py` need their takes and stop the bake with a message that names the missing one, and the announcer is left out.

The takes of the clock theme are called `ck_*` (103 takes from 27 descriptions, 47 shipped). Every shipped sound of the theme is a generated recording and a synthesised body together. The recording gives the attack and the colour. The synthesis gives the exact pitch, the exact time and the weight, because the generated "deep" bells carry almost nothing below 200 Hz. Bells are sums of the partials of a real church bell (hum, prime, minor third, fifth, nominal) with two slightly detuned copies for the slow beat.

`screen.py` rejects takes that are near silent (peak under -24 dBFS or RMS under -45), clipped (over 0.6 percent of samples), late, slow to attack where a hit is needed, dominated by one pure tone, uneven as a loop, or in the wrong part of the spectrum. The newer `strike` and `swell` kinds allow 2 percent clipping and stronger tones, for bonks and saw whine. Of 177 takes (376 s), 28 were rejected, some for more than one reason (8 silent, 5 too dull, 5 only sub bass, 5 too bright, 3 uneven loop, 2 clipped, 2 slow attack, 2 too thin). The bank uses 127. The rest passed but are surplus beyond the number of takes each sound draws.

Many generated impacts and transitions carry over 90 percent of their energy below 120 Hz. `balance` in `gen.py` splits a take into four bands and resets their relative loudness, with at most 18 dB of lift. Most sounds keep a quieter synthesised or recorded layer underneath for consistency. Gun bodies enter 2 ms after the recorded transient with a 4 ms fade in, so the real attack stays in front.

## The kill

The badge appears with the kill and moves like a watch movement, and the sound is made for it. All times are after the kill. Everything is heard 16 ms later than planned here: 10 ms of scheduling and 6 ms of the master compressor.

| ms            | Badge                      | Sound                                                                 | Layer                             |
| ------------- | -------------------------- | --------------------------------------------------------------------- | --------------------------------- |
| 0             | appears                    | a hard steel hammer, a low body thump, a small bell on the first kill | `kill`, `kill.small`, `kill.bell` |
| 90            | locks flat                 | a heavy brass clack                                                   | `kill.works`                      |
| 150, 240, 330 | the ring turns three teeth | three pawl clicks, each a little higher                               | `kill.works`                      |
| 170 to 490    | the title flips            | a dry patter of 44 plastic flaps                                      | `ui.flap`                         |
| 420           | the ruby is pressed in     | a tiny glass and metal ting, and the last bell of the chime           | `kill.works`, `kill.bell`         |
| 460           |                            | the announcer starts                                                  | `vo.*`                            |

The three clicks follow `RATCHET` and the ruby follows `PRESS` in `src/view/badge/motion.ts`. The patter follows `title.show` in `src/view/hud/hud.ts` (a delay of 0.06 s, 16 ms from letter to letter, four flips of 50 ms). Retiming either needs the same change in `LOCK`, `TURN` and `RUBY` in `tools/audio/clock.py`, in `RUBY` and `TITLE` in `chain.ts`, and a bake of `clock`.

### The chain

The chime is one phrase in D, as from a tower clock: A4, E5, F sharp 5, D6. The second kill plays its first two notes, the third kill three, every later kill all four, always spread so that the last note lands on the ruby.

| Kill       | New on top                                                                               |
| ---------- | ---------------------------------------------------------------------------------------- |
| 1          | strike, badge, one small bell                                                            |
| 2          | two bells                                                                                |
| 3          | three bells and a low drum                                                               |
| 4          | four bells and a short blow of low brass                                                 |
| 5          | a deep tower bell (D3) underneath                                                        |
| 6          | a midnight strike (D2, 6 s)                                                              |
| 7 and more | the movement runs wild and the mainspring lets go 1 s after the kill, then the announcer |

Each step adds 0.6 dB. The seventh line waits 1.1 s, because the racing ratchet covered it when it started at 0.46 s.

### Feats

| Callout  | On top of the strike                                                                      |
| -------- | ----------------------------------------------------------------------------------------- |
| `head`   | the watch glass cracks and its splinters fall                                             |
| `saw`    | the ring sings like a blade                                                               |
| `tools`  | a cast iron clang, then the clock chimes out of rhythm and out of tune                    |
| `blast`  | the last tick of a time bomb, then 70 ms later the whole kill                             |
| `slowed` | the same bell in frozen air, 3.4 s long, in place of the small bell, over a softer hammer |
| `split`  | a second strike after 55 ms                                                               |
| `hands`  | two more strikes, 55 ms apart                                                             |
| `boss`   | the biggest bell of the game, cracked                                                     |
| `clash`  | two bells in unison, left and right                                                       |

An explosion always ticks first: `kill.fuse`, then the boom at least 55 ms later.

A `pierce` has its own heavy impact, so the kill of that moment loses its strike (every voice of the kin `kill`) and nothing else. The badge still turns, so its mechanics, bells and feat stay. This is the same whichever of the two cues comes first, and a test compares the two sets for every step and every feat.

### Under fire

Gunfire, rain and everything else in the world step back 4 dB from 30 ms after the kill until the badge has its ruby, and on through the line that follows. Speech and badge are joined into one span, so the level never pumps between them.

The clicks have most of their energy between 5 and 10 kHz, where the carbine is weakest. Measured against continuous carbine fire in third octave bands, with forward masking, over every position between two shots: the clicks and the ruby stand 13 to 19 dB above the gunfire (median of the best three bands) and 9 dB in the worst tenth. The clack stands 9 to 10 dB above it, 5 dB in the worst tenth. The first version of the badge sound was at 2 to 8 dB there, and its third click hardly came through. In a real fight of the autopilot (36 s, ten kills in one chain) the lowest of the 50 badge sounds was 12 dB above the fight.

Several kills in one instant give one confirm at the highest step with the feats of all of them. `marker` with `kill` starts the first step at once, and the `kill` cue of the same moment replaces it before it is heard, so tapes without `kill` cues still confirm.

## Hits

A hit that does not kill is one tick of a watch: 45 ms, steel on brass, tick and tock in turn. It is three recorded latches laid over each other, and the tock is the tick 16 percent lower. A burst runs like a clock and the kill is its strike. On a helmet the glass cracks a little with it (`head`).

## Stopped time

- Stopping (`slow.on`, 2.6 s): two heavy ticks that slow down, a brake, a dull stop at 0.66 s and one overtone (A5) that stays in the air.
- Stopped: `slow.drone`, that overtone at the edge of hearing, and from 1.5 s on one very soft tick every second of real time. The ticks are scheduled 0.15 s ahead, so they are exact live and in a tape (measured 1.000 s apart). When the page stood still for a while, one tick comes at once and the next second counts from there, instead of every missed tick in the next few frames. The heart is silent unless health is low.
- Running again (`slow.off`, 1 s): the spring lets go, the ticks catch up within 0.36 s and the world lands on a thump at 0.37 s.
- Full Stop (`halt`, online only): the town bell tolls twice, low and then an octave above, when somebody calls it. `slow.on` starts so that its dull stop falls on the step the clock stops, and `slow.off` starts at the end. Both share the drone and the ticks with held time.

## Knife

`carve` in `src/audio/gadgets.ts` picks the sounds of a cut from the surface. Cloth and flesh get one of four wet cuts, or a heavier stab. Steel, armour and glass ring, wood knocks, everything hard gets stone, and each has the impact of its surface 9 dB below it. Soft ground takes the impact alone with a little stone. The swing starts with the blow. The cut comes with the event of the rules, 0.15 to 0.28 s later. So a strike into the air is heard as a swing and nothing else.

## Slide

`skid` starts with the body on the ground and moving, and stops when either ends, with a fade of 0.12 s. Outdoors it always rains, so every ground there picks `skid.wet`, and a room `skid.dry`. The surface cannot decide it: the map calls bare ground `dirt`, the streets included. Both are noise shaped in `tools/audio/skid.py`, no recording.

## Announcer

One voice for every line, made with ElevenLabs voice design for this place: "Clock hall announcer", spoken by `eleven_v3`. The style tags in `lines.json` (`[shouting, commanding]` and the like) are sent in front of the text. More than ten other voices from the library and from voice design, the old announcer among them, were auditioned with the same lines. They were compared by speech to text with and without noise, by loudness range and by how alike the takes of one voice are.

| Line                     | Spoken                                                                    |
| ------------------------ | ------------------------------------------------------------------------- |
| chain 2, 3, 4, 5, 6, 7+  | Double kill, Triple kill, Quad kill, Final hour, Midnight, Out of time    |
| streak 5, every 10       | Like clockwork, Timeless                                                  |
| first, head, long, glass | First strike, Headshot, Long hand, Through the glass                      |
| slowed, blast, bank      | Stopped dead, Time bomb, Pendulum                                         |
| saw, tools               | Cut short, Clocked                                                        |
| knife, from behind       | Short hand, Behind time                                                   |
| split, hands             | Split second, All hands down                                              |
| boss, clash              | The Warden is down, In sync                                               |
| start, minute, win, lose | The clock is yours. One minute. Time. Meridian is yours. Your time is up. |
| boss arrival             | The Warden is here                                                        |

The names are the titles in `src/sim/awards.ts`, and a test compares them. Every line has two or three takes, 77 in all, chosen from 152 by transcription.

`voice.py` trims, lowers the voice 5 percent, adds chest and presence, compresses 3.5:1 and mixes in a narrow overdriven copy as an old public address horn. It is mono and nearly dry, which keeps it close and halves its memory.

The queue in `announcer.ts`:

- One line at a time. Lines start at 0.46 s, after the ruby. Queued lines are scheduled ahead, so offline tapes match live play.
- Rank from the top: victory and defeat, the Warden down, all hands down, split second, the chain (higher beats lower), streaks, first strike, one minute, the Warden's arrival, match start, rare callouts (pendulum, in sync), common callouts.
- A higher line cuts off a lower one. First strike, streaks, one minute and the Warden's lines are repeated afterwards if they were cut in their first 60 percent. Lower milestones wait up to 3.5 s, chain lines 0.8 s, rare callouts 1.2 s, and at most three lines are held.
- A kill speaks its chain and milestones. Only when it has none does it speak the first callout in the given order that is allowed.
- Common callouts need 4 s of silence after any line and have their own rest of 10 to 22 s (headshot 22 s). Out of time repeats at most every 5 s.
- Victory or defeat waits for the line of the winning kill. The player's death silences the announcer.
- Voices play on `self` with no pitch variation, so stopped time leaves them alone. The world bus dips 4 dB and the hype bed 6 dB under speech.
- A line missing from the bank is skipped silently and takes no place in the queue.

`ui` with the name `minute` tolls the tower bell once and says "One minute".

## The hype bed

From the first kill a 120 BPM movement runs under play: a low drum on the beat with tick and tock left and right. A ratchet groove with low rods joins at the second kill and low brass and bells from the third, each louder and slightly faster with every step. It holds for 5 s and fades to silence at 12 s, the chain window of `src/sim/combat.ts`. Death stops it in 0.25 s, and kills in the 4 s before respawn do not restart it. The end of the match and leaving the game stop it too.

## Match and Warden

- Start: the clock is wound with five turns, ticks, and strikes once at 2.5 s.
- Victory: a midnight strike, the chime from the top down, low brass, one last tower bell at 3.3 s.
- Defeat: the cracked bell, ticks that slow down and stop, one last tick alone at 3.4 s.
- The Warden arrives with two tolls of its cracked bell (0 and 2.9 s), a tritone in low brass and a chain being wound. The line falls between the tolls. When it dies the same bell strikes for the last time.

## Gadgets and the hand cannon

- An enemy's blade in the live match whines on its way: `src/audio/whine.ts` computes the loop, no file holds it. It gets louder and higher as the blade comes and falls back once it is past. At most three are heard.
- The saw fires with a pneumatic clunk and a falling buzzsaw whine, spins up when drawn and reloads in 2.2 s. On flesh it rips, on armor it grinds, on walls it ricochets.
- Each of the five tools has its own throw, clank and bonk: wrench, hammer, blade, pliers and a heavy gong-like object. Reloading rummages through a toolbox for 1.4 s.
- Reloads are single takes, sped up or slowed to fit `seconds`, and are cut by a draw, a shot or death.
- `clank` loudness follows `power`. Hits on bodies play on `self` with gentle falloff so they stay punchy at range and in bullet time. Other hits mix the tool with the surface impact, duller on soft ground.
- The pistol is now a hand cannon: pitched down, layered with a shotgun and a cannon boom, with a 3.2 s tail and heavier handling.

## Signal flow

Voices go through gain, an optional low-pass and a stereo panner into one of four buses:

- `world`: gunfire, impacts, steps, explosions. Pitched down and low-passed in bullet time.
- `air`: rain, wind, distant storm, roof, room tone, hum, thunder. Ducked under gunfire and fed into `world`.
- `hands`: the player's own weapon handling and landing. Follows bullet time only partly, like the player's own movement.
- `self`: the announcer, hits, kills, the hype bed, gadget hits on bodies, the pierce impact, hurt, heartbeat, UI, stopped time, clash and the Warden's bell. Untouched by bullet time so they stay readable.

The master chain is a compressor (threshold -12 dB, ratio 5), makeup compensation and a soft ceiling that cannot pass -1 dBFS. At most 40 voices play at once, with lower limits per family. The quietest or oldest voice gives way.

## Behaviour

- Input ranges: `health`, `slow`, `shelter` and `loud` are 0..1. `hurt.amount` is damage / 40.
- Panning uses the listener's right vector `(cos yaw, 0, -sin yaw)`. Sounds behind are slightly duller. Active voices follow head turns.
- Shots fired by others are delayed by `(distance - 8) / 343` s, crossfade from the close to the far recording between 12 and 45 m, and lose treble with distance. When the listener is indoors, shots beyond about 10 m are muffled.
- Sustained automatic fire eases off by up to 2.5 dB, and its tails by more.
- `bolt` arrives together with the shot. Its four clicks fall at 30, 46, 64 and 75 percent of a 1.05 s cycle. These and the reload clicks in `mix.ts` follow the knock times of the first-person animations in `src/view/arms/drills/`. A bolt requested during the bullet camera plays when the camera ends. `draw`, a new shot, death or a new reload cancels pending clicks.
- `pierce` is a full level stereo impact with light panning and no distance loss. It replaces the hit tick, the strike of the kill and the flesh impact of the same moment, in either order, and pulls the bullet camera whoosh down.
- `casing` plays at once, so send it when the case lands.
- Bullet time: world pitch falls to 0.56 and the low-pass to 1.3 kHz. The heartbeat runs below 50 percent health.
- Thunder comes 6 to 14 s after the start and then every 22 to 52 s.
- `loadSound` starts muted. `resume()` and `mute(false)` both unmute. If Web Audio is missing or loading fails or takes over 20 s, it resolves to a silent implementation.
- If `listen` stops for 1.5 s while sound is on, as when the game returns to its title screen, bullet time, bullet camera, heartbeat and hype effects are released.

## Measurements

`node tools/audio/check.ts` renders 133 test scenes covering every cue, plus a 38.5 s demo and a 33 s chain of seven kills, and writes spectrograms, `levels.txt`, `demo.wav` and `chain.mp3` to `shots/audio/`. Open `lab/audio.html` in the dev server to audition cues.

No scene produced NaN, clipping or silence. A stress scene with eight automatic weapons, four explosions and an eight-kill chain peaked at -1.7 dBFS. The demo measured -18.1 LUFS integrated, 8.9 LU range and -2.1 dBTP, and rendered in about 2 s. The chain measured -17.5 LUFS integrated and -2.1 dBTP.

Speech to text heard every line of the chain and of the demo correctly, also with the trailer music under it at the same loudness. In a real fight of the autopilot it heard the lines too. Kills 1.2 s apart cut each other's names short there ("Double, triple, quad kill"), which is meant.

Loudness is the loudest 200 ms in LUFS.

| Cue                         | Peak dBFS      | RMS dBFS       | Loudness       |
| --------------------------- | -------------- | -------------- | -------------- |
| shot sniper                 | -4.6           | -24.5          | -11.8          |
| shot carbine                | -6.6           | -25.9          | -16.2          |
| shot pistol                 | -5             | -24.1          | -12.9          |
| shot heavy                  | -6             | -24.5          | -15.4          |
| burst carbine               | -5.8           | -20.3          | -13.5          |
| burst pistol                | -4.4           | -19.7          | -12.9          |
| shot carbine 30m            | -8.8           | -32.7          | -22.6          |
| shot carbine 80m            | -13            | -36.4          | -26.7          |
| explode                     | -5.1           | -21.9          | -12.2          |
| pierce                      | -4.6           | -20.3          | -13.1          |
| pierce slowed               | -4.5           | -23            | -13.1          |
| shatter                     | -14.3          | -34.2          | -21.8          |
| whiz                        | -5.3           | -30.6          | -23.7          |
| clash                       | -12.5          | -32.2          | -20.7          |
| boss                        | -5.4           | -22.8          | -14.9          |
| bolt                        | -8.2           | -29.3          | -22.1          |
| reload carbine              | -8             | -33.7          | -22.5          |
| empty                       | -10.9          | -31.4          | -29.6          |
| casing                      | -22            | -45.7          | -37.3          |
| marker                      | -11.6          | -26            | -27.6          |
| hits                        | -9.6           | -29.4          | -22.1          |
| marker head                 | -5.8           | -26.6          | -23.6          |
| marker kill                 | -3.9           | -22.9          | -16            |
| kill 1                      | -4.4           | -30            | -15.7          |
| kill 2                      | -4.2           | -24.3          | -15.3          |
| kill 3                      | -3.7           | -22.2          | -13.8          |
| kill 4                      | -3.6           | -21.8          | -13.5          |
| kill 5                      | -2.4           | -20.5          | -12.8          |
| kill 6                      | -2.1           | -19.9          | -12            |
| kill 7                      | -2.1           | -19.9          | -11.8          |
| feat head                   | -3.7           | -25.8          | -15.7          |
| feat saw                    | -4.1           | -24.2          | -14.9          |
| feat tools                  | -3             | -25.4          | -15.4          |
| feat blast                  | -4.4           | -24.2          | -14.9          |
| feat slowed                 | -5.1           | -25.7          | -15.6          |
| feat split                  | -4.4           | -22.4          | -14.1          |
| feat hands                  | -4.4           | -21.4          | -13.2          |
| feat boss                   | -2.8           | -21.8          | -13.7          |
| kill 3 pierced              | -4             | -20.8          | -12.7          |
| kill 3 then pierce          | -3.7           | -20.7          | -12.6          |
| fire                        | -5.8           | -19.1          | -13.5          |
| fire kill 1                 | -3.7           | -21.5          | -13.5          |
| fire kill 3                 | -3.7           | -19.2          | -12.8          |
| fire kill 7                 | -2.1           | -17.7          | -11.8          |
| voice clash                 | -4.8           | -23.8          | -15.7          |
| saw fire                    | -7.8           | -24.1          | -15.8          |
| saw reload                  | -15.7          | -33.5          | -25.4          |
| saw on flesh                | -10.6          | -24.9          | -17.5          |
| saw on concrete             | -7.7           | -27.9          | -19.3          |
| tools fire                  | -14.2          | -29.5          | -21.9          |
| tools reload                | -17.8          | -34.8          | -25.9          |
| tools on flesh              | -8.9           | -24.6          | -17.3          |
| tools on concrete           | -8.1           | -29.9          | -21.1          |
| hurt                        | -7.7           | -26.1          | -22.3          |
| heartbeat                   | -14.3          | -30            | -25            |
| death own                   | -8.9           | -25.8          | -16.4          |
| slow on+off                 | -4.9           | -26.8          | -17.8          |
| cinema                      | -10.3          | -26.4          | -20.3          |
| ui click                    | -13            | -32.5          | -32            |
| ui flap                     | -19.4          | -38.3          | -30.9          |
| ui start                    | -9.1           | -25.4          | -15.4          |
| ui minute                   | -11.2          | -24.7          | -15.6          |
| ui win                      | -8.5           | -23.7          | -15.9          |
| ui lose                     | -9.9           | -24.4          | -15.9          |
| ambience outdoor            | -21.7          | -35.1          | -31.2          |
| ambience indoor             | -22.1          | -35.8          | -31.9          |
| ambience thunder            | -14.2          | -33.1          | -24.7          |
| stress                      | -1.7           | -15.6          | -11.2          |
| impacts, 13 surfaces at 5 m | -17 to -6.1    | -35.6 to -30.8 | -27.8 to -23.4 |
| steps, 13 surfaces at 3 m   | -21.5 to -11.8 | -39.1 to -34.2 | -33 to -28.3   |

A shot 10 m to one side is about 11 dB louder in that ear. A carbine shot at 80 m arrives 0.21 s late and its spectral centroid drops from 724 to 516 Hz. Kill scenes from the second step on include the announcer.

## Traps

- Vite's `base: './'` would send lab pages looking in `lab/audio/`. `bankRoot` strips a trailing `/lab/<page>`.
- Web Audio's low-pass `Q` is in dB. -3 is flat.
- `StereoPannerNode` drops a centred mono signal by 3 dB, so mono takes get that back.
- The compressor adds about 6 ms of latency.
- Where `OfflineAudioContext.suspend` exists, long tapes are scheduled in 4 s chunks so finished voices can be freed. Elsewhere everything is scheduled up front.
- A layer of a kill must not have a `gap` in `mix.ts`. `marker` starts the first step and `kill` replaces it in the same instant, so a second start inside the gap would be refused and the layer would go missing. `kill.fuse` has one on purpose: the explosion of the same moment has already ticked.
- `loudness` is taken over 200 ms. Very short sounds get high peaks from it, so the hit tick is baked with a crest limit of 15 dB.
- Short pure tones between 2 and 6 kHz can read as beeps. The first hit tick and ratchet clicks were mostly synthesised partials, and a sound recogniser called a fast burst of hits "electronic beeping". Both are cut from recorded latches now (`latch` in `clock.py`). It calls a fast burst "mouse clicking" and "typing" and a slow row of the same ticks "clock ticking". That recogniser is a weak witness, it answered "laughs" to most of the other sounds. The change is for timbre only: under carbine fire the hit tick is as audible as before (13 dB above the gunfire in the median, 6 dB in the worst tenth).
- Bells die faster than they measure. `sustain` in `clock.py` lifts the ring after the blow by a factor of 2 to 3, otherwise the tower and midnight bells sound like a hit and not like a bell.
- Generated takes start with silence and a soft lead-in. `before_peak` cuts to the attack, otherwise the strike smears by 10 to 30 ms.
- Keep everything in the kill in D. The brass, the rods of the hype bed, the bells and the blade are tuned to it. A generated bell is moved to the nearest useful multiple of its strongest partial (`real` in `clock.py`), because its own pitch is never right.
- Look at the free disk before a bake. With 130 MB left `ffmpeg` stopped in the middle of `voice.mp3`, and the files no longer fitted `bank.json`.

## Known gaps

- Nobody has listened to the mix. Balance was set from measurements, spectrograms and transcription.
- No occlusion from level geometry. The contract only gives the listener's shelter.
- Reload and bolt timing is copied by hand from the arm animations, so retiming those needs the same change in `mix.ts`. The badge times are copied the same way.
- No voices for soldiers. Deaths are body falls.
- Cut short, Clocked and Stopped dead are the lines that speech to text misses first when noise is laid over them. Stopped dead has two takes, most lines have three.
- Nothing sends `ui` `minute` yet.
- The hype bed runs on the audio clock. Pausing the game lets it run on silently while the game's chain window stands still.
- Gadget reloads are not synced to an animation, and the fifth tool was voiced before its model was known. Thrown objects make no sound in flight beyond the launch.
- The distant storm bed comes from the CC0 thunder recording, because the generated loops were uneven.
- Decoded audio takes roughly 197 MB of memory at 48 kHz, 5 MB more than before the clock theme.
- Only tested in Chromium.
