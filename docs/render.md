# Render

`createStage` in `src/view/render/index.ts` owns the WebGLRenderer, the scene, the main camera and every post pass. All tuning constants live in `tune.ts`, `calibrate.ts` (`GAINS`) and `air.ts` (`AIR_MIX`).

## Frame order

1. `world.prepare` with `autoClear` on and the canvas bound.
2. Opaque pass into one RGBA16F target with 4x MSAA and a 24 bit depth texture. Layers 0 and `UNMIRRORED_LAYER`. The shadow map is rendered here and only here.
3. Half resolution pass: GTAO and ray marched sun shafts, packed as (occlusion, outdoor light, indoor light, depth). Then a separable bilateral blur and a temporal resolve with reprojection.
4. The atmosphere is blended into the same multisampled target as `light + scene * transmittance`. Because it is blended in place, multisampled edges survive.
5. Deferred transparent objects, drawn with the same camera into the same target. The atmosphere quad is the first item of this render call, which saves one resolve.
6. Depth of field, only while `look.blur > 0`, blended into the same target.
7. Depth is cleared and `ARMS_LAYER` is drawn with `arms.camera`. The resolved world depth is kept (`resolveDepthBuffer = false`).
8. Exposure meter and adaptation, then the bloom chain.
9. One final pass to the canvas: lens effects, sharpening, bloom, exposure, AgX, grade, overlays, grain, dither.

Fog, occlusion, shafts and depth of field are all finished before the arms are drawn, so no mask is needed and arms materials of any kind stay clean.

## Transparent effects

`split.ts` filters the render list three.js builds for the main scene (`renderer.renderLists.get(scene, 0).finish`). Nothing in the scene graph is hidden or moved, so shadow casters, sorting, `onBeforeRender` hooks and multi material meshes behave as usual. The second call reuses the same camera object, which matters to effects that grab the frame in `onBeforeRender`. Shadow updates, the background and matrix updates are held off during that call. If nothing was deferred the second call is skipped.

Drawn after the atmosphere:

- Additive, subtractive and custom blended materials, also when `transparent` is false but `depthWrite` is false and `depthTest` is true.
- Transparent sprites, points, lines and anything only on `UNMIRRORED_LAYER`.
- Normal blended transparent meshes that do not write depth or have opacity below 0.98.

Kept before the atmosphere, so they receive fog and occlusion:

- Decals: any material with `polygonOffset`, multiply blending, or custom blending that modulates the destination.
- Large or distant normal blended scenery (bounding radius over 120 m or more than 160 m away).
- Transmissive materials, because three.js needs the opaque list for its transmission pass.
- Opaque-looking transparent meshes that write depth.

Deferred objects get no fog of their own. Inside the playable area fog is under 10 percent, so this is hard to see. A distant additive beam stays at full strength.

## Atmosphere

- Calibration happens in `attach`. The exposure anchor and all scattering colours are derived from `world.sun` intensity, `world.ambient` at outdoor spots and a one time capture of `scene.background` into a 32 x 4 table of horizon colour. The look therefore follows whatever light scale the world uses.
- Fog has two exponential height layers (scale heights 260 m and 18 m), a soft start and a soft ceiling. Opacity along the ground: 2.5% at 50 m, 7% at 100 m, 16% at 200 m, 40% at 500 m, 63% at 1 km, 71% at 1.5 km. It never exceeds about 74%, which keeps the core on the horizon readable.
- Fog colour mixes `world.skyColor` with the captured horizon. Sun inscattering uses two Henyey-Greenstein lobes tinted by `world.sunColor`. On sky pixels only a thin band at the horizon is applied.
- Outdoor shafts march 28 steps up to 80 m through `world.sun.shadow.map`. Density is raised where a 64 x 64 summary of the shadow map shows nearby tall occluders, so beams between buildings read while open ground stays clear.
- Indoor dust marches 24 steps inside the nearest `level.rooms` (up to 6 candidates, 4 per ray, 40 m). Streaks are fixed in world space along the sun direction. Without rooms, `world.shelter` drives a fallback.
- Jitter is a generated blue noise tile advanced per frame, resolved over time. History resets on cuts and resizes.
- With no shadow map, shadows disabled or `shadow.intensity` 0, shafts are off and fog is unshadowed.

## Exposure and finish

- A 64 x 64 centre weighted log luminance meter is reduced through its mip chain. Adaptation uses `frame.real`: about 90% in 1 s toward the dark and 0.7 s toward the light. The first 4 frames after `attach` snap.
- Compensation is 60% of the difference, limited to -1.0 and +1.5 stops. Beyond 5 stops the excess is fully compensated so an unexpected light scale cannot leave the game black or white. `look.exposure` multiplies.
- Bloom: 6 levels, 13 tap downsample, Karis average and a soft clamp on the first level, mostly thresholdless with extra weight on highlights.
- AgX with a punchy look, cool shadows, warm highlights, an S curve that eases off in the highlights, vignette and triangular dither. Luminance above 0.9 is compressed before tone mapping so sunlit ground keeps detail. Sharpening is light, skips flat areas and hard edges, and pulls down isolated bright pixels. Grain is barely visible.
- Depth of field: half resolution gather with 40 taps, separate near and far layers and tile dilation so foreground blur spreads over its silhouette. Largest radius is 1.6% of the image height. Suggested values: 0.2 to 0.3 while aiming, 0.7 to 1 for the bullet camera.

## Look controls

`slow` cools and desaturates the periphery, keeps cyan and hot orange, lifts the shadows slightly, adds a trace of edge separation and sends one radial pulse out when it starts, followed by a faint breathing pulse. `hurt` drains the edges into dark red. `flash` adds warm light. `scope` opens a circular lens with a mil-dot reticle, rim distortion, dispersion and an eye box shadow that lags behind turning. `cinema` adds 2.39:1 bars and a stronger grade. `shake` offsets and smears the image. `fade` goes to black. Invalid values are clamped.

## Warm up

On the first frame after `attach`, every material in the scene, hidden ones included, is compiled with the HDR target bound, and the depth of field passes run once. Soldiers spawned later are compiled as soon as they appear, even off screen. Each compiled program is pinned (up to 400), so removing the lobby's soldiers does not discard shaders that deploying needs again. See `warm.ts`.

## Cost

Measured on an NVIDIA L4 (ANGLE D3D11) at 1920 x 1080 with GPU timer queries, in the real world:

| Pass | ms |
| --- | --- |
| Occlusion, shafts, blur, temporal | 0.44 to 0.51 |
| Atmosphere composite and transparents | 0.33 |
| Exposure and bloom | 0.14 |
| Final grade | 0.20 |
| Depth of field when active | 0.6 |

That is about 1.1 ms per frame, 1.7 ms with depth of field. The whole frame with the world took about 5 ms. Above 1350 pixels of height the low resolution passes use a larger divisor so their cost stays flat.

## Lab

`node tools/bench.ts render [filter] [WxH] [query]`. Query options: `&meter` reports metered stops per shot, `&cost` times each pass, `&settle=N`, `&no-shafts` (also `fog`, `occlusion`, `bloom`, `split`), `&world` loads `src/view/world` when present. `inspect(stage)` exposes the same switches.

## Traps

- The in place composite samples the resolved depth texture while drawing into the multisampled framebuffer of the same target. This was verified on llvmpipe and D3D11. Without separate multisample buffers a copy of the depth is used.
- A mesh pushed straight into a render list is not drawn unless three.js prepared its geometry, so the composite quad joins `scene.children` for the duration of the call.
- `resize` sets the pixel ratio and leaves the canvas CSS size alone.
- The canvas does not preserve its drawing buffer. Read pixels in the same task as `draw`.

## Known gaps

- Occlusion and fog share one scalar transmittance, so fog extinction is not coloured.
- Shafts end at the edge of the sun shadow frustum.
- Transparent effects are blurred by the depth behind them.
- Not measured on Apple hardware. The fallback without 4x MSAA is untested.
