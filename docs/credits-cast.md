# Credits: the cast

Every body was bound to the game's own skeleton, got the gloves of `public/soldiers/rifleman.glb` and had its textures packed into one atlas by the scripts in `tools/soldiers/cast`. Baked shade was added. All sources were taken through [Objaverse](https://huggingface.co/datasets/allenai/objaverse).

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/cast/aviator.glb` | [Pilot 3](https://sketchfab.com/3d-models/pilot-3-576c71d46ea6419894fe591fac406897) | [Claus the Modeler](https://sketchfab.com/johnyxtr) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Pilot 3" by Claus the Modeler, licensed under CC BY 4.0. Rebound, hands replaced, trousers and skin darkened. Goggles and scarf are made here. |
| `public/cast/diver.glb` | [The Diver](https://sketchfab.com/3d-models/the-diver-cf096d52e26a4ed397e13c7ccbd52f6b) | [amt16](https://sketchfab.com/amt16) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "The Diver" by amt16, licensed under CC BY 4.0. Simplified, arms lengthened 18 percent, mittens replaced by gloves, brass cuffs kept. |
| `public/cast/watchman.glb` | [Stalker](https://sketchfab.com/3d-models/stalker-5fa82920a45845e386c2a7d778c0972c) | [spytnik](https://sketchfab.com/spytnik) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Stalker" by spytnik, licensed under CC BY 4.0. Face and balaclava replaced by the gas mask of "antiradiation suit - ozk" by [sanyaork](https://sketchfab.com/sanyaork) (CC BY 4.0, see `docs/credits-soldiers.md`), lining of the coat removed, greens muted, arms lengthened 12 percent. |
| `public/cast/astronaut.glb` | [Astronaut](https://sketchfab.com/3d-models/astronaut-c5ca2e57c91549d78cb884b4898eee8b) | [VISBYTE](https://sketchfab.com/engstromtomas) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Astronaut" by VISBYTE, licensed under CC BY 4.0. Simplified from 698,000 triangles with the shape baked into a normal map, arms lengthened 24 percent, orange faded. |
| `public/cast/surgeon.glb` | [Plague Surgeon](https://sketchfab.com/3d-models/plague-surgeon-44be4f673a05452280b8f09d5e03923f) | [Graham](https://sketchfab.com/Graham.Jolliffe) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Plague Surgeon" by Graham, licensed under CC BY 4.0. Base and scalpel removed, pose straightened, simplified, hands replaced, brightened. |
| `public/cast/engineer.glb` | [Engineer character sci-fi](https://sketchfab.com/3d-models/engineer-character-sci-fi-fe39548e9eba43858280ef917cc816e3) | [o0ozexo0o](https://sketchfab.com/dadndan0091) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Engineer character sci-fi" by o0ozexo0o, licensed under CC BY 4.0. Rebound, hands replaced, orange muted. |

## Motion

`public/cast/show.bin`. Entrances, gestures and stands were generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (Kimodo-SOMA-RP-v1.2, [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)), then cut, looped and fitted to our skeleton. Prompts, seeds and SHA-256 digests of the takes are in the header of the file. NVIDIA does not endorse this product. The prompts were encoded with the [Llama-3-Kimodo-GGML](https://huggingface.co/LocalAI-io/Llama-3-Kimodo-GGML) text encoder (Meta Llama 3 Community License). Neither model is part of the game.

## Made here

The goggles and the scarf of the aviator, the cloth simulation, the surface shader and the portraits in `public/ui/cast/`.
