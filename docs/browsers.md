# Browsers

Which browsers the game was tried in, where they differ, and what the game does about it. Everything here was tried on 2 January 2027 on a Linux machine without a graphics card, so all pictures were drawn in software. That shows errors and wrong pictures. It says nothing about speed.

**The WebKit that Playwright brings is not Safari.** It shares the engine for pages, scripts and pictures. Graphics, sound, mouse and keys go through other libraries on Linux than on a Mac. What is right in WebKit here still has to be seen in Safari.

## What was tried

| Browser | Title, match, scope, tool, held time, saw, knife, pause | 20 s of the match by itself | Title and match in a sandboxed frame | Picture taken away | Picture against Chromium |
| --- | --- | --- | --- | --- | --- |
| Chromium 161.0.8219.4 | works | no error in 18.7 s, then the time limit of the run | works | comes back | the model |
| Firefox 162.0.1 | works | no error | works | comes back | same look, 0.4 to 1.8 of 255 apart on average |
| WebKit 27.2, not Safari | works | no error | works | comes back the first time, not the second, see The picture is gone | same look, 0.6 to 1.7 of 255 apart on average |

What is left between the browsers lies on wires, lattice masts, rain and other edges one pixel wide. Each browser smooths them a little differently.

`node tools/browsers.ts` repeats all of it after `npm run build`. Its parts can be chosen:

```sh
node tools/browsers.ts firefox,webkit hand,itself                      # play by hand, then 20 s by itself
node tools/browsers.ts chromium,webkit pictures shots/browsers 960x540  # the same moments side by side
node tools/browsers.ts chromium,firefox,webkit lost                     # take the picture away on purpose
node tools/browsers.ts chromium,chromium:WEBGL_multi_draw pictures      # Chromium with and without one feature
```

After the colon stands what to take away: the name of a WebGL extension, `samples` (no smooth edges in bright pictures), `options` (`createImageBitmap` ignores its options) or the name of something on `window`. It ends with an error on a script error, a failed request, a WebGL error, a shader that does not link, or a picture far from the first browser's. `BROWSER=firefox` or `BROWSER=webkit` in front of the other tools starts them in that browser, for example `BROWSER=webkit node tools/playtest.ts`.

Firefox finds no WebGL on a machine without a graphics card. `tools/launch.ts` sets `MOZ_WEBGL_FORCE_EGL` and `LIBGL_ALWAYS_SOFTWARE` for it on Linux. The browsers come from `npx playwright-core install --with-deps firefox webkit`.

## What a browser can lack

| What | Who lacks it | What the game does | Test |
| --- | --- | --- | --- |
| `KHR_parallel_shader_compile`, tells when a shader is built | Firefox | sets a mark behind the work and asks the mark | `test/ready.test.ts` |
| `WEBGL_multi_draw`, many parts in one call | Firefox | draws the same parts one by one | `test/in-view.test.ts` |
| `WEBGL_provoking_vertex`, which corner speaks for a triangle | none of the three offered it here. It is there for Macs, where it saves work | nothing. All corners of a triangle carry the same values | `test/corners.test.ts` |
| `EXT_texture_filter_anisotropic`, sharp ground at a slant | none of the three | does not ask for it. The ground is softer far away | `test/missing.test.ts` |
| Four samples in half-float pictures, smooth edges | none of the three | draws the view 1.5 times as large and makes it smaller | `test/missing.test.ts` |
| Right answers from `createImageBitmap` | WebKit | reads pictures through an image element | `test/decode.test.ts` |
| A promise from `requestPointerLock` | older Safari and Firefox | counts the refusals from the event | `test/lock.test.ts` |
| `unadjustedMovement`, the mouse without the acceleration of the system | older Firefox ignores it and says yes | believes it only when the browser has read the wish. Otherwise sudden jumps are filtered as before | `test/lock.test.ts` |

Chromium with one of these taken away, against Chromium with everything, in five scenes:

| Taken away | Picture |
| --- | --- |
| `KHR_parallel_shader_compile` | the same in every pixel |
| `WEBGL_multi_draw` | the same in every pixel |
| the options of `createImageBitmap`, so that every picture takes the other way | the same in every pixel |
| `EXT_texture_filter_anisotropic` | 0.5 to 1.9 of 255 apart on average. The ground is a little softer at a slant |
| `samples` | 2.1 to 7.1 of 255 apart on average. The same look, edges and rain drops are drawn a little differently |

The tool holds the game before its first frame. Without that, a busy machine lets a few frames through, and rain, a floating stone and the weapon stand elsewhere in the next run. Two runs of one build still differ now and then, by up to 0.45 of 255 on average, most of it on far masts. Why is open. So run a build twice before you blame a change for such a difference.

One browser takes up to 5 GB of memory here. With four at once on 16 GB, Linux ended one of them, which looks like `Target crashed`.

## Traps

**Pictures with see-through parts.** The game keeps data in the alpha of its pictures, so the colour under a clear spot matters. WebKit's `createImageBitmap` ignores `premultiplyAlpha: 'none'` and `colorSpaceConversion: 'none'`. It reports nothing. A known picture of 2 x 2 pixels came back like this:

| Saved | 200 100 50 255 | 10 250 130 128 | 90 60 30 3 | 222 111 77 0 |
| --- | --- | --- | --- | --- |
| Chromium, Firefox | 200 100 50 255 | 10 250 130 128 | 90 60 30 3 | 222 111 77 0 |
| WebKit | 200 100 50 255 | 9 249 129 128 | 85 0 0 3 | 0 0 0 0 |

`src/view/decode.ts` looks at this picture once. If it comes out right, pictures are decoded as before. If only the clear parts are wrong, pictures with alpha go through an image element, a texture and `readPixels`, which was exact in all three. If the solid parts are wrong too, or the browser refuses the options, every picture goes that way. A difference of 8 is accepted, because private windows add a little noise to `readPixels`. Pictures in `public/` carry no colour profile. Keep it that way, WebKit would apply it.

**Upside down.** `UNPACK_FLIP_Y_WEBGL` does nothing to an `ImageBitmap` but turns `ImageData` over. Since a picture can now be either, every texture needs `flipY = false`. Turn a picture with the second argument of `pictureFrom`.

Firefox writes "WebGL context was lost" once at the start. That is the small context for the known picture, which is given back at once when the browser passes.

**When is a shader built?** Firefox cannot say. The game used to treat every shader as ready there, and the first look at one held the picture until it was built. Firefox builds shaders in order in another process, so a mark (`fenceSync`) set behind them is reached when they are done. One mark serves all shaders asked about in the same moment.

**Sound starts only inside a press.** Safari wants `resume()` inside the click or key press itself. The game used to ask once all sounds were decoded, which is too late for that. `src/audio/awake.ts` asks at once when the sound is made and on every press until it runs. In WebKit and Firefox the sound ran after one click on Deploy. A machine without a sound device leaves Firefox's sound asleep for ever. To try it there, start `pulseaudio` with `module-null-sink`.

**Sound that starts late.** WebKit leaves the 1,105 samples (23 ms) in front that an mp3 encoder adds. Chromium and Firefox cut them off. The pulse at the start of each file already takes care of it: `syncShift` in `src/audio/bank.ts` found 0 samples in Chromium and Firefox and 1,105 in WebKit, for all ten files. Keep the pulse when a file is made anew.

**Keys the browser wants.** In a match the game keeps all keys except Esc, F5, F11 and F12. Firefox would otherwise open its search bar on `/` and `'`, and Alt its menu. No page can keep Ctrl+W, Ctrl+T and Ctrl+N. Crouching needs one tap of Ctrl, so the game says so the first time Ctrl is held, and while Ctrl is down the browser asks before it closes the tab. In a sandboxed frame that question needs `allow-modals`. The frame of Open Web Arcade, as `tools/playtest.ts` copies it, does not have it, so there only the hint helps. Tried in Chromium: with Ctrl held it asks, without Ctrl it closes at once. On a Mac these keys go with Cmd, so nothing is said there.

**Other keyboards.** Keys count by their place, so WASD lies under the same fingers on a French keyboard. The names follow what is printed: Chrome tells them at the start, the others teach them with every key pressed. One letter in the wrong place is enough to know a French or a German keyboard. A sandboxed frame needs `allow="keyboard-map"` for the first way.

**Shift and the right mouse button in Firefox.** With the mouse held by the game no menu opens. Tried with real mouse events in a Firefox window. With a free mouse, when the browser refused to hold it, Firefox opens its own menu and no page can stop it.

**Inside the frame of Open Web Arcade.** The game runs there in a sandboxed frame without an origin of its own. Nothing can be saved in such a frame, and a browser may treat a picture made from bytes as a stranger's. All three read the known picture exactly in there, through an image element too. WebKit reports `'allow-orientation-lock' is an invalid sandbox flag` as an error. It means the frame, not the game, and `tools/playtest.ts` does not count it.

**The picture is gone.** A browser can take the graphics card away at any time. The game starts anew when the picture comes back, or after four seconds if it does not. A second loss within a minute shows a message and a button, so a broken driver does not start the game over and over. The time of the last loss is kept in `history.state`, which lives through a reload and not in a new tab.

`node tools/browsers.ts chromium,firefox,webkit lost` takes the picture away on the title, in the armory, in a match and twice in a row. Chromium and Firefox come back every time.

WebKit came back from a loss on the title and, in a page of its own, from a loss in the armory. One after the other in the same page it stood still, in both runs: some 30 s after the second loss WebKit had put an empty process in the place of the page. The system log names no reason. That process held 4.9 GB after two starts of the game, so memory is a guess and no more. A loss in a match and two in a row were therefore never reached in WebKit. The tool does not notice this and waits without end, so stop it by hand.

**A start that fails.** The reason stays on the loading screen, whatever else is still loading (`createWords` takes a last word). `whyNoStart` in `src/game/rescue.ts` turns the two reasons a player can do something about into plain words: the browser is too old, or it gives no WebGL 2.

## Oldest versions

| Browser | From | Because of |
| --- | --- | --- |
| Chrome | 97 | `findLastIndex` |
| Firefox | 113 (May 2023) | `DecompressionStream('deflate')` |
| Safari | 16.4 (March 2023) | `DecompressionStream('deflate')` |

Older ones stop on the loading screen with a message. There is no other way around `DecompressionStream`, a decision: whoever lacks it has a browser from before spring 2023. Firefox before 121 and Safari before 17.2 know less CSS (`:has()`, `linear()`), which changes how menus move and not whether they work. These numbers come from the published tables of each feature. Only the three versions above were tried.

## Still to be seen on real computers

With Safari on a Mac, best on one with an Apple chip and one with an Intel chip:

- time to the title and frames per second, also in low-power mode, where Safari halves them
- the worn ground, leaves and the blade of the knife beside Chrome on the same screen
- sound from the first Deploy, and loops without a gap
- holding the mouse, Esc, and holding it again. The speed of the mouse against Chrome
- Ctrl with a click, which a Mac takes for the right button
- the extra graphics context for the known picture, whether it costs time at the start

With Firefox on Windows:

- frames per second in a fight, without `WEBGL_multi_draw`
- time to the title and the first seconds of a match. Windows builds shaders more slowly than Linux
- the speed of the mouse when Windows enlarges the screen to 125 or 150 percent
- the question before Ctrl+W closes the tab, on openwebarcade.com and on its own page

On any of them: the game inside Open Web Arcade, and a lost graphics card (`chrome://gpucrash` in Chrome, a driver restart with Win+Ctrl+Shift+B).
