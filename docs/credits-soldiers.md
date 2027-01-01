# Credits: soldiers

## Bodies

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/soldiers/rifleman.glb`, `rifleman1.webp`, `marksman.glb`, `marksman1.webp` | [antiradiation suit - ozk](https://sketchfab.com/3d-models/antiradiation-suit-ozk-2e815542505d48d8be91e9f7dbebfd0a), through Objaverse | [sanyaork](https://sketchfab.com/sanyaork) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "antiradiation suit - ozk" by sanyaork, licensed under CC BY 4.0. Rebound to a shared humanoid skeleton in a T-pose and scaled to 1.82 m. Torso weights spread over four spine bones. Wrist computer and striped arm ribbon removed; the marksman also loses the backpack, harness and chest filters. Textures recoloured per team and packed into one atlas, roughness lowered slightly. Lenses split off, cloth arm bands added. |
| `public/soldiers/marksman.glb` (cape) | [Sniper](https://sketchfab.com/3d-models/sniper-911961c499f04440a1ad9a953df282ff), through Objaverse | [tnnv](https://sketchfab.com/tnnv) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Sniper" by tnnv, licensed under CC BY 4.0. Only the ghillie cape is used. Refitted to the suit, reweighted, desaturated and tinted per team, with generated normal and roughness maps. |
| `public/soldiers/warden.glb` | [Speznaz1K](https://sketchfab.com/3d-models/speznaz1k-e92cf8059df143f4b41d90bc751b5605), through Objaverse | [sanyaork](https://sketchfab.com/sanyaork) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Speznaz1K" by sanyaork, licensed under CC BY 4.0. Rebound to the shared skeleton, widened 8 percent and scaled to 2.2 m. Visor closed, unweighted armour pieces bound, textures recoloured and packed. Coolant tanks and their frame are made here. |

## Weapons

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/soldiers/guns.glb` (`carbine`) | [Game Ready Yugoslavia M70](https://sketchfab.com/3d-models/game-ready-ak-47-4e9ee694cce444848572446bbafa0e4a), through `public/arms/carbine.glb` | [Jazavac](https://sketchfab.com/Jazavac) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Game Ready Yugoslavia M70" by Jazavac, licensed under CC BY 4.0. The first-person version (see `docs/credits-arms.md`) merged into one mesh, reduced to about 6,000 triangles, maps at 2048. |
| `public/soldiers/guns.glb` (`sniper`) | [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62), through `public/arms/sniper.glb` | Mateusz Sadek (Poly Haven) | [CC0](https://polyhaven.com/license) | The first-person version with its longer scope merged into one mesh, reduced to about 6,000 triangles, maps packed at 1024 each. |
| `public/soldiers/guns.glb` (`pistol`) | [Service Pistol](https://polyhaven.com/a/service_pistol), through the Tallyman of [Drowned Shift](https://github.com/marginsystems/drowned-shift) | Mateusz Sadek (Poly Haven); reworked by Margin Systems | [CC0](https://polyhaven.com/license) | Drowned Shift's 3,900 triangle version, maps at 1024. |
| `public/soldiers/guns.glb` (`heavy`) | [Bren Mk1 LMG](https://sketchfab.com/3d-models/bren-mk1-lmg-df74f7e3720d469e8bf425407e7ddc34), through the Foghorn of [Drowned Shift](https://github.com/marginsystems/drowned-shift) | [maximiliaanmaene](https://sketchfab.com/maximiliaanmaene); reworked by Margin Systems | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Bren Mk1 LMG" by maximiliaanmaene, licensed under CC BY 4.0. Drowned Shift rebuilt it to its proportions. Its 3,900 triangle version is used with maps at 1024. |

## Motion

`public/soldiers/motion.bin`. Every clip names its source in the file header.

**Generated motion.** The idles, the walk, run, crouch and sprint cycles, the side and heavy hits and most deaths were generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (Kimodo-SOMA-RP, [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)), then cut, smoothed, looped, lengthened, mirrored in some cases and fitted to our skeleton. Prompts, seeds and SHA-256 digests of the takes used are in the `kimodo` entry of the file header. NVIDIA does not endorse this product.

**Quaternius.** `Hit_Chest`, `Hit_Head` and `Hit_Knockback` from the [Universal Animation Library](https://quaternius.itch.io/universal-animation-library) and [Universal Animation Library 2](https://quaternius.itch.io/universal-animation-library-2) by Quaternius, CC0 1.0. Retargeted, retimed and, for the back hit, bent.

**Mesh2Motion.** `rifle-reload`, `turn-left-90` and `turn-right-90` from [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) at commit `342da14`, CC0 1.0. Turns retargeted and retimed. The reload keeps only the timing and reach of the take; the gun and hand paths are made here.

The optional motion in `private/soldiers/` comes from Adobe Mixamo, with some clips generated with NVIDIA Kimodo. It is not part of the repository and may not be redistributed.
