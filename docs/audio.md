# Audio

`src/audio/index.ts` exports `loadSound` for the live game and `renderTape` for trailers. Both drive the same `Engine` (`src/audio/engine.ts`) on a `BaseAudioContext`. Every engine call takes an explicit time, so a tape rendered offline at 48 kHz stereo matches what the live game plays.

## Layout

| File | Role |
| --- | --- |
| `src/audio/index.ts` | Live wrapper with mute and error guards, offline tape renderer |
| `src/audio/engine.ts` | Turns cues and ear updates into layered sounds, ambience, heartbeat, thunder |
| `src/audio/mixer.ts` | Buses, voices, voice limiting, reverb, ducking, master chain |
| `src/audio/mix.ts` | The mix: level, voice limits, distance and reverb send of every sound, reload timing |
| `src/audio/space.ts` | Panning, distance falloff, air absorption, travel delay, bullet time curves |
| `src/audio/rooms.ts` | Generated impulse responses and the output ceiling curve |
| `src/audio/bank.ts` | Loads and decodes `public/audio/` |
| `tools/audio/*.py` | Offline baker that builds the bank |
| `tools/audio/generate.py`, `prompts.json` | Generates takes with ElevenLabs from the prompt list |
| `tools/audio/screen.py`, `gen.py` | Screens generated takes and layers the good ones into the bank |
| `tools/audio/check.ts`, `src/lab/audio.ts` | Renders every cue in headless Chromium and measures it |

## Bank

All sounds are baked ahead of time into four MP3 files plus `bank.json` (5.4 MB, 274 takes of 100 sounds). Each entry is `[file, start, length, loudness, mark]`. `loudness` is the K-weighted level of the loudest 200 ms (the average for loops), and the mixer scales each take to the target in `mix.ts`. Rebalancing needs no rebake. `mark` is the time of the loudest click in a mechanism sound, used to land it on its moment in a reload.

Each file starts with a 20 ms sync burst at 0.25 s. The loader finds it and shifts every offset, which cancels decoder delay differences between browsers. Loops carry 0.25 s of wrapped audio on both sides.

To rebuild on a Linux machine: `bash tools/audio/setup.sh && /tmp/audio-env/bin/python tools/audio/fetch.py && /tmp/audio-env/bin/python tools/audio/bake.py`. Sources are cached in `/tmp/stillfall-audio`. `tools/audio/used.txt` lists every recording that ended up in the bank.

## Generated takes

`tools/audio/generate.py` reads `ELEVENLABS_API_KEY` from the environment, writes to `GEN_DIR` or `gen/`, skips takes that already exist and stops at 250 s. Raw takes stay outside the repository. The baker looks for them in `GEN_DIR` or `gen/`. Without them it falls back to the synthesised recipes, so a rebake from a clean checkout loses the generated layers.

`screen.py` rejects takes that are near silent (peak under -24 dBFS or RMS under -45), clipped (over 0.6 percent of samples), late, slow to attack where a hit is needed, dominated by one pure tone, uneven as a loop, or in the wrong part of the spectrum. Of 87 takes (248.5 s), 20 were rejected (8 silent, 5 only sub bass, 3 uneven loop, 2 clipped, 1 slow attack, 1 too bright), so 67 passed. The bank uses 64 of them (the `gen/` entries in `tools/audio/used.txt`). The other 3 passed but the baker does not draw them: `count` in `tools/audio/bake.py` caps how many takes a pool feeds into a sound (5 for whiz, 3 for glass, explode, clash, marker, head and kill, 2 for slow and cinema off), and surplus takes beyond the cap are left out.

Many generated impacts and transitions carry over 90 percent of their energy below 120 Hz. `balance` in `gen.py` splits a take into four bands and resets their relative loudness, with at most 18 dB of lift. Most sounds keep a quieter synthesised or recorded layer underneath for consistency. Gun bodies enter 2 ms after the recorded transient with a 4 ms fade in, so the real attack stays in front.

## Signal flow

Voices go through gain, an optional low-pass and a stereo panner into one of four buses:

- `world`: gunfire, impacts, steps, explosions. Pitched down and low-passed in bullet time.
- `air`: rain, wind, distant storm, roof, room tone, hum, thunder. Ducked under gunfire and fed into `world`.
- `hands`: the player's own weapon handling and landing. Follows bullet time only partly, like the player's own movement.
- `self`: hit confirms, the pierce impact, hurt, heartbeat, UI, time effects, clash and the boss siren. Untouched by bullet time so they stay readable.

The master chain is a compressor (threshold -12 dB, ratio 5), makeup compensation and a soft ceiling that cannot pass -1 dBFS. At most 40 voices play at once, with lower limits per family. The quietest or oldest voice gives way.

## Behaviour

- Input ranges: `health`, `slow`, `shelter` and `loud` are 0..1. `hurt.amount` is damage / 40.
- Panning uses the listener's right vector `(cos yaw, 0, -sin yaw)`. Sounds behind are slightly duller. Active voices follow head turns.
- Shots fired by others are delayed by `(distance - 8) / 343` s, crossfade from the close to the far recording between 12 and 45 m, and lose treble with distance. When the listener is indoors, shots beyond about 10 m are muffled.
- Sustained automatic fire eases off by up to 2.5 dB, and its tails by more.
- `bolt` arrives together with the shot. Its four clicks fall at 30, 46, 64 and 75 percent of a 1.05 s cycle. These and the reload clicks in `mix.ts` follow the knock times of the first-person animations in `src/view/arms/drills/`. A bolt requested during the bullet camera plays when the camera ends. `draw`, a new shot, death or a new reload cancels pending clicks.
- `pierce` is a full level stereo impact with light panning and no distance loss. It replaces the hit confirm and flesh impact of the same moment, in either order, and pulls the bullet camera whoosh down.
- `casing` plays at once, so send it when the case lands.
- Bullet time: world pitch falls to 0.56 and the low-pass to 1.3 kHz. The heartbeat runs below 50 percent health and during bullet time.
- Thunder comes 6 to 14 s after the start and then every 22 to 52 s.
- `loadSound` starts muted. `resume()` and `mute(false)` both unmute. If Web Audio is missing or loading fails or takes over 20 s, it resolves to a silent implementation.
- If `listen` stops for 1.5 s while sound is on, as when the game returns to its title screen, bullet time, bullet camera and heartbeat effects are released.

## Measurements

`node tools/audio/check.ts` renders 79 test scenes covering every cue, plus a 38.5 s demo, and writes spectrograms, `levels.txt` and `demo.wav` to `shots/audio/`. Open `lab/audio.html` in the dev server to audition cues.

No scene produced NaN, clipping or silence. A stress scene with eight automatic weapons and four explosions peaked at -2.6 dBFS. The demo measured -20.7 LUFS integrated, 8.4 LU range and -4.3 dBTP, and rendered in about 2.5 s.

Loudness is the loudest 200 ms in LUFS.

| Cue | Peak dBFS | RMS dBFS | Loudness |
| --- | --- | --- | --- |
| shot sniper | -4.6 | -24.5 | -11.8 |
| shot carbine | -6.6 | -25.9 | -16.2 |
| shot pistol | -6.9 | -27 | -16.8 |
| shot heavy | -6 | -24.5 | -15.4 |
| burst carbine | -5.8 | -20.3 | -13.5 |
| shot carbine 30m | -8.8 | -32.7 | -22.6 |
| shot carbine 80m | -13 | -36.4 | -26.7 |
| explode | -4.9 | -21.7 | -12.1 |
| pierce | -4.7 | -20.4 | -13.2 |
| pierce slowed | -4.7 | -22.3 | -12.8 |
| shatter | -14.3 | -34.2 | -21.8 |
| whiz | -5.3 | -30.6 | -23.7 |
| clash | -12.5 | -32.2 | -20.7 |
| boss | -11.9 | -28.4 | -20.7 |
| bolt | -8.2 | -29.3 | -22.1 |
| reload carbine | -8 | -33.7 | -22.5 |
| empty | -10.9 | -31.4 | -29.6 |
| casing | -22.3 | -45.8 | -37.4 |
| marker | -13.3 | -27 | -27 |
| marker head | -8.8 | -27 | -22.8 |
| marker kill | -7 | -23.3 | -20.6 |
| hurt | -7.6 | -26.1 | -22.3 |
| heartbeat | -14.3 | -30 | -25 |
| death own | -8.9 | -25.8 | -16.4 |
| slow on+off | -9.4 | -26.4 | -18.7 |
| cinema | -10 | -25.9 | -19.8 |
| ui click | -13.1 | -32.5 | -32 |
| ui start | -10.5 | -31.1 | -23.4 |
| ui win | -15.4 | -31 | -23.1 |
| ui lose | -15.2 | -29.7 | -23.1 |
| ambience outdoor | -21.7 | -35.1 | -31.2 |
| ambience indoor | -22.1 | -35.8 | -31.9 |
| ambience thunder | -14.2 | -33.1 | -24.7 |
| stress | -2.6 | -16.8 | -10.5 |
| impacts, 13 surfaces at 5 m | -17 to -6.1 | -35.6 to -30.8 | -27.8 to -23.4 |
| steps, 13 surfaces at 3 m | -21.5 to -11.8 | -39.1 to -34.2 | -33 to -28.3 |

A shot 10 m to one side is about 10 dB louder in that ear. A carbine shot at 80 m arrives 0.21 s late and its spectral centroid drops from 724 to 516 Hz. In bullet time the centroid of a carbine shot drops to 169 Hz.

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
- No voices for soldiers. Deaths are body falls. Generated callouts were skipped because their quality and accent cannot be checked by measurement.
- The bullet time drone is still synthesised, and the distant storm bed comes from the CC0 thunder recording, because the generated loops were uneven.
- Decoded audio takes roughly 110 MB of memory.
- Only tested in Chromium.
