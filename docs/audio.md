# Audio

`src/audio/index.ts` exports `loadSound` for the live game and `renderTape` for trailers. Both drive the same `Engine` (`src/audio/engine.ts`) on a `BaseAudioContext`. Every engine call takes an explicit time, so a tape rendered offline at 48 kHz stereo matches what the live game plays.

## Layout

| File | Role |
| --- | --- |
| `src/audio/index.ts` | Live wrapper with mute and error guards, offline tape renderer |
| `src/audio/engine.ts` | Turns cues and ear updates into layered sounds, ambience, heartbeat, thunder |
| `src/audio/announcer.ts` | Voice queue: which line to say, priorities, preemption, rate limits |
| `src/audio/chain.ts` | Escalation of the kill confirm and the envelope of the hype bed |
| `src/audio/spree.ts` | Plays confirms, the hype bed and the announcer on the mixer |
| `src/audio/gadgets.ts` | Chooses the sounds of the saw launcher and the thrown tools |
| `src/audio/mixer.ts` | Buses, voices, voice limiting, reverb, ducking, master chain |
| `src/audio/mix.ts` | The mix: level, voice limits, distance and reverb send of every sound, reload timing |
| `src/audio/space.ts` | Panning, distance falloff, air absorption, travel delay, bullet time curves |
| `src/audio/rooms.ts` | Generated impulse responses and the output ceiling curve |
| `src/audio/bank.ts` | Loads and decodes `public/audio/` |
| `tools/audio/*.py` | Offline baker that builds the bank |
| `tools/audio/hype.py`, `gadgets.py`, `voice.py` | Recipes for kill confirms, the hype bed, gadgets and announcer processing |
| `tools/audio/generate.py`, `prompts.json`, `lines.json` | Generates effects and announcer takes with ElevenLabs |
| `tools/audio/screen.py`, `gen.py` | Screens generated takes and layers the good ones into the bank |
| `tools/audio/check.ts`, `src/lab/audio.ts` | Renders every cue in headless Chromium and measures it |

## Bank

All sounds are baked ahead of time into 7 MP3 files plus `bank.json` (8.5 MB, 393 takes of 155 sounds). Each entry is `[file, start, length, loudness, mark]`. `loudness` is the K-weighted level of the loudest 200 ms (the average for loops), and the mixer scales each take to the target in `mix.ts`. Rebalancing needs no rebake. `mark` is the time of the loudest click in a mechanism sound, used to land it on its moment in a reload. For announcer lines (`vo.*`) it is the length of the speech without the reverb tail.

Each file starts with a 20 ms sync burst at 0.25 s. The loader finds it and shifts every offset, which cancels decoder delay differences between browsers. Loops carry 0.25 s of wrapped audio on both sides.

To rebuild on a Linux machine: `bash tools/audio/setup.sh && /tmp/audio-env/bin/python tools/audio/fetch.py && /tmp/audio-env/bin/python tools/audio/bake.py`. Sources are cached in `/tmp/stillfall-audio`. `tools/audio/used.txt` lists every recording that ended up in the bank. `AUDIO_OUT` sends a trial bake elsewhere and `AUDIO_ONLY=voice` rebakes only the announcer inside an existing bank.

## Generated takes

`tools/audio/generate.py` reads `ELEVENLABS_API_KEY` from the environment, writes to `GEN_DIR` or `gen/`, skips takes that already exist and stops at 450 s of effects and 6000 characters of speech. Raw takes stay outside the repository. The baker looks for them in `GEN_DIR` or `gen/`. Without them every effect falls back to its synthesised recipe and the announcer is left out, so a rebake from a clean checkout loses the generated layers and all voice lines.

`screen.py` rejects takes that are near silent (peak under -24 dBFS or RMS under -45), clipped (over 0.6 percent of samples), late, slow to attack where a hit is needed, dominated by one pure tone, uneven as a loop, or in the wrong part of the spectrum. The newer `strike` and `swell` kinds allow 2 percent clipping and stronger tones, for bonks and saw whine. Of 177 takes (376 s), 28 were rejected, some for more than one reason (8 silent, 5 too dull, 5 only sub bass, 5 too bright, 3 uneven loop, 2 clipped, 2 slow attack, 2 too thin). The bank uses 127. The rest passed but are surplus beyond the number of takes each sound draws.

Many generated impacts and transitions carry over 90 percent of their energy below 120 Hz. `balance` in `gen.py` splits a take into four bands and resets their relative loudness, with at most 18 dB of lift. Most sounds keep a quieter synthesised or recorded layer underneath for consistency. Gun bodies enter 2 ms after the recorded transient with a 4 ms fade in, so the real attack stays in front.

## Announcer

One voice, "Xavier - Dominating, Metalic Announcer" from the ElevenLabs voice library, spoken by `eleven_multilingual_v2` with stability 0.3 to 0.4 and style 0.6 to 0.75. That voice is a professional clone verified on this model, which keeps it consistent across lines. "First blood" uses `eleven_v3` with the same voice, because nearly every v2 take of it was heard as "first blot". `tools/audio/lines.json` holds the script. 98 takes (1161 characters) were generated and transcribed with ElevenLabs speech to text. `keep` lists the 61 takes of 22 lines that shipped. Every shipped take was transcribed correctly again after processing, and so were all six lines inside the mixed chain demo.

| Line | Spoken |
| --- | --- |
| chain 2, 3, 4, 5, 6+ | Double kill, Triple kill, Quad kill, Rampage, Unstoppable |
| streak 5, 10 | Killing spree, Godlike |
| first, head, long, glass | First blood, Headshot, Long shot, Through the glass |
| slowed, blast, bank | Time's up / Frozen, Blown away, Bank shot |
| saw | Sliced / Buzzkill |
| tools | Bonk / Handyman / Nailed it / Tool time / Home improvement |
| boss, clash | Warden down, Denied / Bullet clash |
| ui start, win, lose | Fight / Prepare to fight, Victory, Defeat / You lose |
| boss arrival | The Warden approaches / Warden incoming / Here comes the Warden |

`voice.py` trims silence and breath, adds chest and presence, cuts mud, compresses 3:1 and adds a short stereo arena reverb with three slap echoes (0.8 s, or 1.2 s on the biggest lines). Voice takes skip `screen.py`, which is tuned for impacts. Spoken lines were left out of earlier versions; they are in now, checked by transcription.

The queue in `announcer.ts`:

- One line at a time. Lines start 0.22 s after the kill so the confirm lands first. Queued lines are scheduled ahead, so offline tapes match live play.
- Rank from the top: victory and defeat, multikills (higher beats lower), Warden down, streaks, first blood, Warden warning, match start, rare callouts (bank shot, clash), common callouts.
- A higher line cuts off a lower one. A milestone cut off in its first 60 percent is repeated afterwards. A lower milestone waits up to 3.5 s, a rare callout up to 1.2 s, and at most three lines are held.
- A kill speaks its multikill and milestones. Only when it has none does it speak the first callout in the given order that is allowed.
- Common callouts need 4 s of silence after any line and have their own rest of 10 to 22 s (headshot 22 s). Unstoppable repeats at most every 5 s.
- Victory or defeat waits for the line of the winning kill. The player's death silences the announcer.
- Voices play on `self` with no pitch variation, so bullet time leaves them alone. The world bus dips 4 dB and the hype bed 6 dB under speech.
- A line missing from the bank is skipped silently and takes no place in the queue.

## Kill confirms and the hype bed

`kill` is a layered crunch with a sub drop and a tuned stab in D. Each further step of the chain raises it 2 semitones, up to 10 at the sixth kill, adds 0.9 dB and one more layer: a slam (2), a rising shimmer (3), a brass stab (4), a crash and crowd roar (5), and a second stab a fifth up (6). The sub drop, slam and crash follow at half the interval to keep their weight.

`marker` with `kill` starts the first step at once. The `kill` cue of the same moment replaces it before it is heard, so tapes without `kill` cues still confirm. Several kills in one instant give one confirm at the highest step. Under a `pierce` the crunch and sub drop are left out and the other layers play 5 dB down.

From the first kill a 128 BPM pulse runs under play. A groove joins at the second kill and a gated chord layer from the third, each louder and slightly faster with every step. It holds for 5 s and fades to silence at 12 s, the chain window of `src/sim/combat.ts`. Death stops it in 0.25 s, and kills in the 4 s before respawn do not restart it. The end of the match and leaving the game stop it too.

## Gadgets and the hand cannon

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
- `self`: the announcer, hit confirms, the hype bed, gadget hits on bodies, the pierce impact, hurt, heartbeat, UI, time effects, clash and the boss siren. Untouched by bullet time so they stay readable.

The master chain is a compressor (threshold -12 dB, ratio 5), makeup compensation and a soft ceiling that cannot pass -1 dBFS. At most 40 voices play at once, with lower limits per family. The quietest or oldest voice gives way.

## Behaviour

- Input ranges: `health`, `slow`, `shelter` and `loud` are 0..1. `hurt.amount` is damage / 40.
- Panning uses the listener's right vector `(cos yaw, 0, -sin yaw)`. Sounds behind are slightly duller. Active voices follow head turns.
- Shots fired by others are delayed by `(distance - 8) / 343` s, crossfade from the close to the far recording between 12 and 45 m, and lose treble with distance. When the listener is indoors, shots beyond about 10 m are muffled.
- Sustained automatic fire eases off by up to 2.5 dB, and its tails by more.
- `bolt` arrives together with the shot. Its four clicks fall at 30, 46, 64 and 75 percent of a 1.05 s cycle. These and the reload clicks in `mix.ts` follow the knock times of the first-person animations in `src/view/arms/drills/`. A bolt requested during the bullet camera plays when the camera ends. `draw`, a new shot, death or a new reload cancels pending clicks.
- `pierce` is a full level stereo impact with light panning and no distance loss. It replaces the hit confirm, the body of the kill confirm and the flesh impact of the same moment, in either order, and pulls the bullet camera whoosh down.
- `casing` plays at once, so send it when the case lands.
- Bullet time: world pitch falls to 0.56 and the low-pass to 1.3 kHz. The heartbeat runs below 50 percent health and during bullet time.
- Thunder comes 6 to 14 s after the start and then every 22 to 52 s.
- `loadSound` starts muted. `resume()` and `mute(false)` both unmute. If Web Audio is missing or loading fails or takes over 20 s, it resolves to a silent implementation.
- If `listen` stops for 1.5 s while sound is on, as when the game returns to its title screen, bullet time, bullet camera, heartbeat and hype effects are released.

## Measurements

`node tools/audio/check.ts` renders 116 test scenes covering every cue, plus a 38.5 s demo and a 30 s five-kill chain, and writes spectrograms, `levels.txt`, `demo.wav` and `chain.mp3` to `shots/audio/`. Open `lab/audio.html` in the dev server to audition cues.

No scene produced NaN, clipping or silence. A stress scene with eight automatic weapons, four explosions and an eight-kill chain peaked at -2.3 dBFS. The demo measured -17.8 LUFS integrated, 9.9 LU range and -3.5 dBTP, and rendered in about 3.6 s. The chain demo measured -18.8 LUFS integrated and -2.6 dBTP.

Loudness is the loudest 200 ms in LUFS.

| Cue | Peak dBFS | RMS dBFS | Loudness |
| --- | --- | --- | --- |
| shot sniper | -4.6 | -24.5 | -11.8 |
| shot carbine | -6.6 | -25.9 | -16.2 |
| shot pistol | -5 | -24.1 | -12.9 |
| shot heavy | -6 | -24.5 | -15.4 |
| burst carbine | -5.8 | -20.3 | -13.5 |
| burst pistol | -4.4 | -19.7 | -12.9 |
| shot carbine 30m | -8.8 | -32.7 | -22.6 |
| shot carbine 80m | -13 | -36.4 | -26.7 |
| explode | -4.9 | -21.7 | -12.1 |
| pierce | -4.6 | -20.3 | -13.1 |
| pierce slowed | -4.3 | -22.4 | -13 |
| shatter | -14.3 | -34.2 | -21.8 |
| whiz | -5.3 | -30.6 | -23.7 |
| clash | -12.5 | -32.2 | -20.7 |
| boss | -7.5 | -22.3 | -15.3 |
| bolt | -8.2 | -29.3 | -22.1 |
| reload carbine | -8 | -33.7 | -22.5 |
| empty | -10.9 | -31.4 | -29.6 |
| casing | -22 | -45.7 | -37.3 |
| marker | -13.3 | -27 | -27 |
| marker head | -8.8 | -27 | -22.8 |
| marker kill | -6 | -23 | -15.3 |
| kill 1 | -6.3 | -28.7 | -14.9 |
| kill 2 | -4.5 | -21.2 | -13.9 |
| kill 3 | -4 | -20.6 | -13 |
| kill 4 | -4.1 | -20.8 | -12 |
| kill 5 | -3.6 | -21.3 | -11.6 |
| kill 6 | -3 | -19.8 | -11.2 |
| voice clash | -12.8 | -24 | -16.6 |
| saw fire | -7.8 | -24.1 | -15.8 |
| saw reload | -15.7 | -33.5 | -25.4 |
| saw on flesh | -10.6 | -24.9 | -17.5 |
| saw on concrete | -7.7 | -27.9 | -19.3 |
| tools fire | -14.2 | -29.5 | -21.9 |
| tools reload | -17.8 | -34.8 | -25.9 |
| tools on flesh | -8.9 | -24.6 | -17.3 |
| tools on concrete | -8.1 | -29.9 | -21.1 |
| hurt | -7.7 | -26.1 | -22.3 |
| heartbeat | -14.3 | -30 | -25 |
| death own | -8.9 | -25.8 | -16.4 |
| slow on+off | -9.8 | -26.4 | -18.6 |
| cinema | -10.1 | -25.9 | -19.9 |
| ui click | -13 | -32.5 | -32 |
| ui start | -9.1 | -25.2 | -15.4 |
| ui win | -8.3 | -22 | -15.4 |
| ui lose | -9.2 | -24.1 | -15.7 |
| ambience outdoor | -21.7 | -35.1 | -31.2 |
| ambience indoor | -22.1 | -35.8 | -31.9 |
| ambience thunder | -14.2 | -33.1 | -24.7 |
| stress | -2.3 | -15.7 | -10.5 |
| impacts, 13 surfaces at 5 m | -17 to -6.1 | -35.6 to -30.8 | -27.8 to -23.4 |
| steps, 13 surfaces at 3 m | -21.5 to -11.8 | -39.1 to -34.2 | -33 to -28.3 |

A shot 10 m to one side is about 11 dB louder in that ear. A carbine shot at 80 m arrives 0.21 s late and its spectral centroid drops from 724 to 516 Hz. In bullet time the centroid of a carbine shot drops to 169 Hz. Kill scenes from the second step on include the announcer.

## Traps

- Vite's `base: './'` would send lab pages looking in `lab/audio/`. `bankRoot` strips a trailing `/lab/<page>`.
- Web Audio's low-pass `Q` is in dB. -3 is flat.
- `StereoPannerNode` drops a centred mono signal by 3 dB, so mono takes get that back.
- The compressor adds about 6 ms of latency.
- Where `OfflineAudioContext.suspend` exists, long tapes are scheduled in 4 s chunks so finished voices can be freed. Elsewhere everything is scheduled up front.

## Known gaps

- Nobody has listened to the mix. Balance was set from measurements and spectrograms.
- No occlusion from level geometry. The contract only gives the listener's shelter.
- Reload and bolt timing is copied by hand from the arm animations, so retiming those needs the same change in `mix.ts`.
- No voices for soldiers. Deaths are body falls.
- The announcer voice was chosen from its description and checked by transcription only. "First blood" comes from another model and may differ slightly in timbre. "Bank shot" has a single take.
- The hype bed runs on the audio clock. Pausing the game lets it run on silently while the game's chain window stands still.
- Gadget reloads are not synced to an animation, and the fifth tool was voiced before its model was known. Thrown objects make no sound in flight beyond the launch.
- The bullet time drone is still synthesised, and the distant storm bed comes from the CC0 thunder recording, because the generated loops were uneven.
- Decoded audio takes roughly 190 MB of memory at 48 kHz, about 80 MB of it for the announcer, confirms and gadgets.
- Only tested in Chromium.
