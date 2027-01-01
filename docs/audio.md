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
| `tools/audio/check.ts`, `src/lab/audio.ts` | Renders every cue in headless Chromium and measures it |

## Bank

All sounds are baked ahead of time into four MP3 files plus `bank.json` (5.4 MB, 269 takes of 98 sounds). Each entry is `[file, start, length, loudness, mark]`. `loudness` is the K-weighted level of the loudest 200 ms (the average for loops), and the mixer scales each take to the target in `mix.ts`. Rebalancing needs no rebake. `mark` is the time of the loudest click in a mechanism sound, used to land it on its moment in a reload.

Each file starts with a 20 ms sync burst at 0.25 s. The loader finds it and shifts every offset, which cancels decoder delay differences between browsers. Loops carry 0.25 s of wrapped audio on both sides.

To rebuild on a Linux machine: `bash tools/audio/setup.sh && /tmp/audio-env/bin/python tools/audio/fetch.py && /tmp/audio-env/bin/python tools/audio/bake.py`. Sources are cached in `/tmp/stillfall-audio`. `tools/audio/used.txt` lists every recording that ended up in the bank.

## Signal flow

Voices go through gain, an optional low-pass and a stereo panner into one of four buses:

- `world`: gunfire, impacts, steps, explosions. Pitched down and low-passed in bullet time.
- `air`: rain, wind, roof, room tone, hum, thunder. Ducked under gunfire and fed into `world`.
- `hands`: the player's own weapon handling and landing. Follows bullet time only partly, like the player's own movement.
- `self`: hit confirms, hurt, heartbeat, UI, time effects, clash and the boss siren. Untouched by bullet time so they stay readable.

The master chain is a compressor (threshold -12 dB, ratio 5), makeup compensation and a soft ceiling that cannot pass -1 dBFS. At most 40 voices play at once, with lower limits per family. The quietest or oldest voice gives way.

## Behaviour

- Input ranges: `health`, `slow`, `shelter` and `loud` are 0..1. `hurt.amount` is damage / 40.
- Panning uses the listener's right vector `(cos yaw, 0, -sin yaw)`. Sounds behind are slightly duller. Active voices follow head turns.
- Shots fired by others are delayed by `(distance - 8) / 343` s, crossfade from the close to the far recording between 12 and 45 m, and lose treble with distance. When the listener is indoors, shots beyond about 10 m are muffled.
- Sustained automatic fire eases off by up to 2.5 dB, and its tails by more.
- `bolt` arrives together with the shot. Its four clicks fall at 30, 46, 64 and 75 percent of a 1.05 s cycle. These and the reload clicks in `mix.ts` follow the knock times of the first-person animations in `src/view/arms/drills/`. A bolt requested during the bullet camera plays when the camera ends. `draw`, a new shot, death or a new reload cancels pending clicks.
- `casing` plays at once, so send it when the case lands.
- Bullet time: world pitch falls to 0.56 and the low-pass to 1.3 kHz. The heartbeat runs below 50 percent health and during bullet time.
- Thunder comes 6 to 14 s after the start and then every 22 to 52 s.
- `loadSound` starts muted. `resume()` and `mute(false)` both unmute. If Web Audio is missing or loading fails or takes over 20 s, it resolves to a silent implementation.
- If `listen` stops for 1.5 s while sound is on, as when the game returns to its title screen, bullet time, bullet camera and heartbeat effects are released.

## Measurements

`node tools/audio/check.ts` renders 76 test scenes covering every cue, plus a 38 s demo, and writes spectrograms, `levels.txt` and `demo.wav` to `shots/audio/`. Open `lab/audio.html` in the dev server to audition cues.

No scene produced NaN, clipping or silence. A stress scene with eight automatic weapons and four explosions peaked at -2.8 dBFS. The demo measured -20.6 LUFS integrated, 9.4 LU range and -3.8 dBTP, and rendered in about 2.5 s.

Loudness is the loudest 200 ms in LUFS.

| Cue | Peak dBFS | RMS dBFS | Loudness |
| --- | --- | --- | --- |
| shot sniper | -4.5 | -24.5 | -12 |
| shot carbine | -5.7 | -26.9 | -16.6 |
| shot pistol | -8.2 | -27.7 | -17.2 |
| shot heavy | -6 | -24.5 | -15.5 |
| burst carbine | -5.7 | -20.8 | -13.9 |
| shot carbine 30m | -8.8 | -32.7 | -22.8 |
| shot carbine 80m | -13.1 | -36.3 | -26.7 |
| explode | -5.3 | -23.6 | -12.2 |
| shatter | -9.4 | -32.1 | -20.9 |
| whiz | -5.5 | -30 | -23.2 |
| clash | -11.3 | -31 | -20.9 |
| boss | -14.5 | -28.3 | -21.8 |
| bolt | -8.4 | -29.3 | -22 |
| reload carbine | -8 | -33.7 | -22.5 |
| empty | -10.9 | -31.5 | -29.6 |
| casing | -22 | -45.8 | -37.4 |
| marker | -9.4 | -25.4 | -27 |
| marker head | -10.2 | -27 | -22.8 |
| marker kill | -7.6 | -21.9 | -19.5 |
| hurt | -7.3 | -26.1 | -22.3 |
| heartbeat | -12.8 | -29.4 | -25 |
| death own | -8.9 | -25.8 | -16.4 |
| slow on+off | -9 | -26 | -17.7 |
| cinema | -9.8 | -25.1 | -19.7 |
| ui click | -15.1 | -29.8 | -32 |
| ui win | -13 | -30 | -21.1 |
| ambience outdoor | -22.2 | -35.5 | -31.5 |
| ambience indoor | -21.2 | -35.8 | -33.2 |
| ambience thunder | -13.7 | -34.5 | -24.6 |
| stress | -2.8 | -16.9 | -10.7 |
| impacts, 13 surfaces at 5 m | -17 to -6.1 | -35.6 to -30.8 | -27.8 to -23.4 |
| steps, 13 surfaces at 3 m | -21.5 to -11.8 | -39.1 to -34.2 | -33 to -28.3 |

A shot 10 m to one side is about 10 dB louder in that ear. A carbine shot at 80 m arrives 0.21 s late and its spectral centroid drops from 688 to 527 Hz. In bullet time the centroid of a carbine shot drops to 174 Hz.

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
- Decoded audio takes roughly 110 MB of memory.
- Only tested in Chromium.
