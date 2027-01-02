# Assets

The code of Stillfall is under the MIT license in `LICENSE`. The assets below keep their own licenses. This page collects the credit files in `docs/`.

## World credits

Except for the Greenery kit, third-party models and textures in `public/world/` come from [Poly Haven](https://polyhaven.com/license) or [ambientCG](https://docs.ambientcg.com/license/) under CC0 1.0.
The [Greenery free sampler](https://gamedevkits.com/greenery) by Mergestorm, Inc. supplies the English oak, dogwood, male fern, meadow grass and buttercup meshes and textures in `public/world/grove/`, plus meadow and litter ground layers. The kit uses the MIT license in `grove/MIT.txt`. The original CC0 photo and scan credits ship in `grove/credits.json`. Three.js and meshoptimizer use MIT. The Basis Universal transcoder uses Apache 2.0. Their licenses ship beside the kit.
All other content in `public/world` (architecture, terrain, the breached core, signs, posters, decals, foliage cards, facade details, baked light and light probes) was generated for this project by the scripts in `tools/world`.
Lettering in `decals.webp` was rasterised with the DejaVu Sans Bold font (Bitstream Vera licence, which permits use in images). No font file is shipped.

### Sky

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `sky.webp`, `sky.hdr` | [cedar_bridge_sunset_1](https://polyhaven.com/a/cedar_bridge_sunset_1) | Dario Barresi | CC0 | Mirrored and turned, sun lifted to 18 degrees, sun disc and skyline removed, cloud relief strengthened, violet cast taken out, re-encoded |

### Surfaces

Changes for every surface: colour graded toward the game palette, large-scale variation reduced, part of the occlusion folded into colour, normal x, y and remapped roughness packed into one map, re-encoded.

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| `surfaces/plaster_c.webp`, `surfaces/plaster_d.jpg` (2048 px) | [plastered_wall_03](https://polyhaven.com/a/plastered_wall_03) | Rob Tuytel | CC0 |
| `surfaces/worn_c.webp`, `surfaces/worn_d.jpg` (2048 px) | [damaged_plaster](https://polyhaven.com/a/damaged_plaster) | Amal Kumar | CC0 |
| `surfaces/concrete_c.webp`, `surfaces/concrete_d.jpg` (2048 px) | [concrete_layers_02](https://polyhaven.com/a/concrete_layers_02) | Rob Tuytel | CC0 |
| `surfaces/inner_c.webp`, `surfaces/inner_d.jpg` (2048 px) | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | Amal Kumar | CC0 |
| `surfaces/terrazzo_c.webp`, `surfaces/terrazzo_d.jpg` (2048 px) | [terrazzo_tiles](https://polyhaven.com/a/terrazzo_tiles) | Amal Kumar | CC0 |
| `surfaces/asphalt_c.webp`, `surfaces/asphalt_d.jpg` (2048 px) | [asphalt_02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | CC0 |
| `surfaces/dirt_c.webp`, `surfaces/dirt_d.jpg` (2048 px) | [red_laterite_soil_stones](https://polyhaven.com/a/red_laterite_soil_stones) | Amal Kumar | CC0 |
| `surfaces/paving_c.webp`, `surfaces/paving_d.jpg` (2048 px) | [large_grey_tiles](https://polyhaven.com/a/large_grey_tiles) | Rob Tuytel | CC0 |
| `surfaces/brick_c.webp`, `surfaces/brick_d.jpg` (1024 px) | [factory_brick](https://polyhaven.com/a/factory_brick) | Rob Tuytel | CC0 |
| `surfaces/peel_c.webp`, `surfaces/peel_d.jpg` (1024 px) | [peeling_painted_wall](https://polyhaven.com/a/peeling_painted_wall) | Dimitrios Savva | CC0 |
| `surfaces/board_c.webp`, `surfaces/board_d.jpg` (1024 px) | [concrete_wall_006](https://polyhaven.com/a/concrete_wall_006) | Dario Barresi, Charlotte Baglioni | CC0 |
| `surfaces/trim_c.webp`, `surfaces/trim_d.jpg` (1024 px) | [brushed_concrete](https://polyhaven.com/a/brushed_concrete) | Dario Barresi, Dimitrios Savva | CC0 |
| `surfaces/tile_c.webp`, `surfaces/tile_d.jpg` (1024 px) | [worn_tile_floor](https://polyhaven.com/a/worn_tile_floor) | Dimitrios Savva | CC0 |
| `surfaces/boards_c.webp`, `surfaces/boards_d.jpg` (1024 px) | [wood_floor_worn](https://polyhaven.com/a/wood_floor_worn) | Dimitrios Savva | CC0 |
| `surfaces/lino_c.webp`, `surfaces/lino_d.jpg` (1024 px) | [old_linoleum_flooring_01](https://polyhaven.com/a/old_linoleum_flooring_01) | Charlotte Baglioni | CC0 |
| `surfaces/slab_c.webp`, `surfaces/slab_d.jpg` (1024 px) | [concrete_floor_damaged_01](https://polyhaven.com/a/concrete_floor_damaged_01) | Rob Tuytel | CC0 |
| `surfaces/walltile_c.webp`, `surfaces/walltile_d.jpg` (1024 px) | [long_white_tiles](https://polyhaven.com/a/long_white_tiles) | Jenelle van Heerden, Sergej Majboroda | CC0 |
| `surfaces/wood_c.webp`, `surfaces/wood_d.jpg` (1024 px) | [fine_grained_wood](https://polyhaven.com/a/fine_grained_wood) | Rob Tuytel | CC0 |
| `surfaces/planks_c.webp`, `surfaces/planks_d.jpg` (1024 px) | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | CC0 |
| `surfaces/siding_c.webp`, `surfaces/siding_d.jpg` (1024 px) | [green_rough_planks](https://polyhaven.com/a/green_rough_planks) | Rob Tuytel | CC0 |
| `surfaces/paint_c.webp`, `surfaces/paint_d.jpg` (1024 px) | [green_metal_rust](https://polyhaven.com/a/green_metal_rust) | Rob Tuytel | CC0 |
| `surfaces/rust_c.webp`, `surfaces/rust_d.jpg` (1024 px) | [rusty_metal_04](https://polyhaven.com/a/rusty_metal_04) | Amal Kumar | CC0 |
| `surfaces/steel_c.webp`, `surfaces/steel_d.jpg` (1024 px) | [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | CC0 |
| `surfaces/iron_c.webp`, `surfaces/iron_d.jpg` (1024 px) | [worn_corrugated_iron](https://polyhaven.com/a/worn_corrugated_iron) | Jenelle van Heerden, Dimitrios Savva | CC0 |
| `surfaces/cloth_c.webp`, `surfaces/cloth_d.jpg` (1024 px) | [hessian_230](https://polyhaven.com/a/hessian_230) | colormass, Rico Cilliers | CC0 |
| `surfaces/rubble_c.webp`, `surfaces/rubble_d.jpg` (1024 px) | [concrete_debris](https://polyhaven.com/a/concrete_debris) | Amal Kumar | CC0 |
| `surfaces/bark_c.webp`, `surfaces/bark_d.jpg` (1024 px) | [bark_willow_02](https://polyhaven.com/a/bark_willow_02) | Charlotte Baglioni | CC0 |
| `surfaces/tar_c.webp`, `surfaces/tar_d.jpg` (1024 px) | [bitumen](https://polyhaven.com/a/bitumen) | Rob Tuytel | CC0 |
| `surfaces/rock_c.webp`, `surfaces/rock_d.jpg` (1024 px) | [cliff_side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden, Dario Barresi | CC0 |
| `surfaces/steppe_c.webp`, `surfaces/steppe_d.jpg` (1024 px) | [dirt_aerial_03](https://polyhaven.com/a/dirt_aerial_03) | Rob Tuytel | CC0 |

### Props

Geometry lives in `props.bin` and textures in the shared sheets under `props/`. Changes: parts merged, origin moved to the base centre, triangles reduced, geometry quantized, textures resized and packed.

| Name in `props.json` | Source | Author | Licence | Triangles |
| --- | --- | --- | --- | --- |
| desk | [metal_office_desk](https://polyhaven.com/a/metal_office_desk) | Ulan Cabanilla | CC0 | 6898 to 2999 |
| radio | [vintage_radio_transceiver](https://polyhaven.com/a/vintage_radio_transceiver) | Mateusz Sadek | CC0 | 42350 to 5439 |
| chem | [chemistry_set](https://polyhaven.com/a/chemistry_set) | Jiří Ptáček | CC0 | 41958 to 6994 |
| bed | [old_bed_frame](https://polyhaven.com/a/old_bed_frame) | Luca B | CC0 | 49990 to 3872 |
| daybed | [vintage_day_bed](https://polyhaven.com/a/vintage_day_bed) | Aron Łyczek | CC0 | 2715 to 2715 |
| rack | [worn_metal_rack](https://polyhaven.com/a/worn_metal_rack) | Luca B | CC0 | 6372 to 3058 |
| crate | [wooden_military_crate](https://polyhaven.com/a/wooden_military_crate) | Prabhjinder Singh | CC0 | 22986 to 1716 |
| crate2 | [old_military_crate](https://polyhaven.com/a/old_military_crate) | Jack Mavar | CC0 | 8670 to 1491 |
| table | [dining_table](https://polyhaven.com/a/dining_table) | Aron Łyczek | CC0 | 1048 to 1048 |
| table2 | [wooden_table_02](https://polyhaven.com/a/wooden_table_02) | Serhii Khromov | CC0 | 196 to 196 |
| table3 | [painted_wooden_table](https://polyhaven.com/a/painted_wooden_table) | Kirill Sannikov | CC0 | 600 to 600 |
| chair | [painted_wooden_chair_01](https://polyhaven.com/a/painted_wooden_chair_01) | Kuutti Siitonen | CC0 | 724 to 724 |
| stool | [metal_stool_02](https://polyhaven.com/a/metal_stool_02) | Ulan Cabanilla | CC0 | 6532 to 841 |
| bench | [painted_wooden_bench](https://polyhaven.com/a/painted_wooden_bench) | Kirill Sannikov | CC0 | 630 to 630 |
| cabinet | [painted_wooden_cabinet](https://polyhaven.com/a/painted_wooden_cabinet) | Kirill Sannikov | CC0 | 2227 to 1800 |
| cupboard | [painted_wooden_cabinet_02](https://polyhaven.com/a/painted_wooden_cabinet_02) | Kirill Sannikov | CC0 | 966 to 966 |
| nightstand | [painted_wooden_nightstand](https://polyhaven.com/a/painted_wooden_nightstand) | Kirill Sannikov | CC0 | 470 to 470 |
| drawers | [drawer_cabinet](https://polyhaven.com/a/drawer_cabinet) | Ulan Cabanilla | CC0 | 26406 to 3000 |
| bookshelf | [wooden_bookshelf_worn](https://polyhaven.com/a/wooden_bookshelf_worn) | Ulan Cabanilla | CC0 | 10106 to 2000 |
| shelves | [steel_frame_shelves_01](https://polyhaven.com/a/steel_frame_shelves_01) | James Ray Cock | CC0 | 4348 to 1999 |
| armchair | [mid_century_lounge_chair](https://polyhaven.com/a/mid_century_lounge_chair) | Kuutti Siitonen | CC0 | 6148 to 2500 |
| files | [vintage_wooden_drawer_01](https://polyhaven.com/a/vintage_wooden_drawer_01) | James Ray Cock | CC0 | 5184 to 2262 |
| tv | [Television_01](https://polyhaven.com/a/Television_01) | Gabriel Radić | CC0 | 1918 to 1200 |
| meter | [retro_multimeter](https://polyhaven.com/a/retro_multimeter) | elli moeller | CC0 | 8948 to 1878 |
| scope | [vintage_spacecraft_instrument](https://polyhaven.com/a/vintage_spacecraft_instrument) | Michał Wiśniewski | CC0 | 13279 to 2769 |
| microscope | [vintage_microscope](https://polyhaven.com/a/vintage_microscope) | Luis José Fernández Rodríguez | CC0 | 20631 to 2516 |
| papers | [office_notepads](https://polyhaven.com/a/office_notepads) | Ulan Cabanilla | CC0 | 666 to 666 |
| clipboard | [clipboard](https://polyhaven.com/a/clipboard) | ProgrammerOnCoffee | CC0 | 6176 to 632 |
| books | [book_encyclopedia_set_01](https://polyhaven.com/a/book_encyclopedia_set_01) | John Malcolm | CC0 | 67306 to 3298 |
| clock | [wall_clock](https://polyhaven.com/a/wall_clock) | PierreB3D | CC0 | 3658 to 917 |
| medkit | [medical_box](https://polyhaven.com/a/medical_box) | Ulan Cabanilla | CC0 | 3718 to 894 |
| cart | [tool_cart](https://polyhaven.com/a/tool_cart) | Savva Zakharov | CC0 | 29394 to 3000 |
| drill | [old_drill_press](https://polyhaven.com/a/old_drill_press) | Harsh Vardhan Singh | CC0 | 21842 to 2984 |
| welder | [portable_welding_cart](https://polyhaven.com/a/portable_welding_cart) | Georgii Gorbunov | CC0 | 29418 to 4239 |
| compressor | [old_military_compressor](https://polyhaven.com/a/old_military_compressor) | Brian Speight | CC0 | 79042 to 5213 |
| chest | [metal_tool_chest](https://polyhaven.com/a/metal_tool_chest) | Yann Kervran, John Hutcheson | CC0 | 13360 to 2055 |
| toolbox | [metal_toolbox](https://polyhaven.com/a/metal_toolbox) | Mateusz Sadek | CC0 | 14228 to 1222 |
| stove | [electric_stove](https://polyhaven.com/a/electric_stove) | Kuutti Siitonen | CC0 | 13914 to 2813 |
| kettle | [vintage_electric_kettle](https://polyhaven.com/a/vintage_electric_kettle) | SV Garip | CC0 | 14838 to 1624 |
| pot | [pot_enamel_01](https://polyhaven.com/a/pot_enamel_01) | Kuutti Siitonen | CC0 | 11416 to 1000 |
| chalkboard | [standing_chalkboard_01](https://polyhaven.com/a/standing_chalkboard_01) | ParzivalCG | CC0 | 2372 to 804 |
| lamp | [industrial_pipe_lamp](https://polyhaven.com/a/industrial_pipe_lamp) | Mateusz Sadek | CC0 | 8626 to 1515 |
| car | [covered_car](https://polyhaven.com/a/covered_car) | MP | CC0 | 12592 to 5999 |
| barrier | [concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02) | Amal Kumar | CC0 | 23822 to 1500 |
| barrel | [Barrel_01](https://polyhaven.com/a/Barrel_01) | Jorge Camacho | CC0 | 2682 to 1200 |
| drum | [barrel_03](https://polyhaven.com/a/barrel_03) | Serhii Khromov | CC0 | 1473 to 899 |
| tank | [propane_tank](https://polyhaven.com/a/propane_tank) | Slinc | CC0 | 5238 to 1500 |
| utility | [utility_box_02](https://polyhaven.com/a/utility_box_02) | James Ray Cock | CC0 | 6268 to 1500 |
| jerrycan | [metal_jerrycan_green](https://polyhaven.com/a/metal_jerrycan_green) | Ulan Cabanilla | CC0 | 9636 to 997 |
| box | [cardboard_box_01](https://polyhaven.com/a/cardboard_box_01) | Rahul Chaudhary | CC0 | 16952 to 500 |
| bin | [plastic_container](https://polyhaven.com/a/plastic_container) | PierreB3D | CC0 | 4070 to 800 |
| basket | [plastic_crate_02](https://polyhaven.com/a/plastic_crate_02) | Fabi_G | CC0 | 5840 to 1500 |
| case | [wooden_crate_02](https://polyhaven.com/a/wooden_crate_02) | James Ray Cock, Jurita Burger | CC0 | 5176 to 1222 |
| ladder | [wooden_ladder_02](https://polyhaven.com/a/wooden_ladder_02) | JN_3DPRINTINGNERD | CC0 | 6126 to 1200 |
| tyre | [old_tyre](https://polyhaven.com/a/old_tyre) | MP | CC0 | 2880 to 900 |
| ammo | [ammo_box](https://polyhaven.com/a/ammo_box) | DanKit | CC0 | 4382 to 655 |
| suitcase | [vintage_suitcase](https://polyhaven.com/a/vintage_suitcase) | Maximilian Schuster | CC0 | 16474 to 1494 |
| thermos | [modified_thermos](https://polyhaven.com/a/modified_thermos) | Alex Weber | CC0 | 11576 to 700 |
| oiltin | [oil_tin](https://polyhaven.com/a/oil_tin) | Niklas | CC0 | 2834 to 499 |
| phone | [vintage_telephone_wall_clock](https://polyhaven.com/a/vintage_telephone_wall_clock) | Adrian C | CC0 | 15864 to 1566 |
| boulder | [namaqualand_boulder_03](https://polyhaven.com/a/namaqualand_boulder_03) | Jenelle van Heerden, Dario Barresi | CC0 | 64826 to 2500 |
| boulder2 | [namaqualand_boulder_04](https://polyhaven.com/a/namaqualand_boulder_04) | Jenelle van Heerden | CC0 | 59066 to 2500 |
| stone | [namaqualand_boulder_05](https://polyhaven.com/a/namaqualand_boulder_05) | Jenelle van Heerden, Dario Barresi | CC0 | 89618 to 1138 |
| stone2 | [namaqualand_boulder_02](https://polyhaven.com/a/namaqualand_boulder_02) | Greg Zaal, Rico Cilliers | CC0 | 97964 to 1499 |
| cliff | [namaqualand_cliff_02](https://polyhaven.com/a/namaqualand_cliff_02) | Dario Barresi, Rico Cilliers | CC0 | 194080 to 9000 |
| cliff2 | [namaqualand_cliff_01](https://polyhaven.com/a/namaqualand_cliff_01) | Jenelle van Heerden, Rico Cilliers | CC0 | 94369 to 6000 |
| branches | [dry_branches_medium_01](https://polyhaven.com/a/dry_branches_medium_01) | Rico Cilliers | CC0 | 16803 to 1499 |

## Credits: the cast

Every body was bound to the game's own skeleton, got the gloves of `public/soldiers/rifleman.glb` and had its textures packed into one atlas by the scripts in `tools/soldiers/cast`. Baked shade was added. All sources were taken through [Objaverse](https://huggingface.co/datasets/allenai/objaverse).

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/cast/aviator.glb` | [Pilot 3](https://sketchfab.com/3d-models/pilot-3-576c71d46ea6419894fe591fac406897) | [Claus the Modeler](https://sketchfab.com/johnyxtr) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Pilot 3" by Claus the Modeler, licensed under CC BY 4.0. Rebound, hands replaced, trousers and skin darkened. Goggles and scarf are made here. |
| `public/cast/diver.glb` | [The Diver](https://sketchfab.com/3d-models/the-diver-cf096d52e26a4ed397e13c7ccbd52f6b) | [amt16](https://sketchfab.com/amt16) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "The Diver" by amt16, licensed under CC BY 4.0. Simplified, arms lengthened 18 percent, mittens replaced by gloves, brass cuffs kept. |
| `public/cast/watchman.glb` | [Stalker](https://sketchfab.com/3d-models/stalker-5fa82920a45845e386c2a7d778c0972c) | [spytnik](https://sketchfab.com/spytnik) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Stalker" by spytnik, licensed under CC BY 4.0. Face and balaclava replaced by the gas mask of "antiradiation suit - ozk" by [sanyaork](https://sketchfab.com/sanyaork) (CC BY 4.0, see `docs/credits-soldiers.md`), lining of the coat removed, greens muted, arms lengthened 12 percent. |
| `public/cast/astronaut.glb` | [Astronaut](https://sketchfab.com/3d-models/astronaut-c5ca2e57c91549d78cb884b4898eee8b) | [VISBYTE](https://sketchfab.com/engstromtomas) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Astronaut" by VISBYTE, licensed under CC BY 4.0. Simplified from 698,000 triangles with the shape baked into a normal map, arms lengthened 24 percent, orange faded. |
| `public/cast/surgeon.glb` | [Plague Surgeon](https://sketchfab.com/3d-models/plague-surgeon-44be4f673a05452280b8f09d5e03923f) | [Graham](https://sketchfab.com/Graham.Jolliffe) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Plague Surgeon" by Graham, licensed under CC BY 4.0. Base and scalpel removed, pose straightened, simplified, hands replaced, brightened. |
| `public/cast/engineer.glb` | [Engineer character sci-fi](https://sketchfab.com/3d-models/engineer-character-sci-fi-fe39548e9eba43858280ef917cc816e3) | [o0ozexo0o](https://sketchfab.com/dadndan0091) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Engineer character sci-fi" by o0ozexo0o, licensed under CC BY 4.0. Rebound, hands replaced, orange muted. |

### Motion

`public/cast/show.bin`. Entrances, gestures and stands were generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (Kimodo-SOMA-RP-v1.2, [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)), then cut, looped and fitted to our skeleton. Prompts, seeds and SHA-256 digests of the takes are in the header of the file. NVIDIA does not endorse this product. The prompts were encoded with the [Llama-3-Kimodo-GGML](https://huggingface.co/LocalAI-io/Llama-3-Kimodo-GGML) text encoder (Meta Llama 3 Community License). Neither model is part of the game.

### Made here

The goggles and the scarf of the aviator, the cloth simulation, the surface shader and the portraits in `public/ui/cast/`.

## Credits: soldiers

### Bodies

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/soldiers/rifleman.glb`, `rifleman1.webp`, `marksman.glb`, `marksman1.webp` | [antiradiation suit - ozk](https://sketchfab.com/3d-models/antiradiation-suit-ozk-2e815542505d48d8be91e9f7dbebfd0a), through Objaverse | [sanyaork](https://sketchfab.com/sanyaork) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "antiradiation suit - ozk" by sanyaork, licensed under CC BY 4.0. Rebound to a shared humanoid skeleton in a T-pose and scaled to 1.82 m. Torso weights spread over four spine bones. Wrist computer and striped arm ribbon removed; the marksman also loses the backpack, harness and chest filters. Textures recoloured per team and packed into one atlas, roughness lowered slightly. Lenses split off, cloth arm bands added. |
| `public/soldiers/marksman.glb` (cape) | [Sniper](https://sketchfab.com/3d-models/sniper-911961c499f04440a1ad9a953df282ff), through Objaverse | [tnnv](https://sketchfab.com/tnnv) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Sniper" by tnnv, licensed under CC BY 4.0. Only the ghillie cape is used. Refitted to the suit, reweighted, desaturated and tinted per team, with generated normal and roughness maps. |
| `public/soldiers/warden.glb`, `warden1.webp` | [Speznaz1K](https://sketchfab.com/3d-models/speznaz1k-e92cf8059df143f4b41d90bc751b5605), through Objaverse | [sanyaork](https://sketchfab.com/sanyaork) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Speznaz1K" by sanyaork, licensed under CC BY 4.0. Rebound to the shared skeleton, widened 8 percent and scaled to 2.2 m. Visor closed, unweighted armour pieces bound, textures recoloured and packed. Coolant tanks and their frame are made here. |

### Weapons

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/soldiers/guns.glb` (`carbine`) | [Game Ready Yugoslavia M70](https://sketchfab.com/3d-models/game-ready-ak-47-4e9ee694cce444848572446bbafa0e4a), through `public/arms/carbine.glb` | [Jazavac](https://sketchfab.com/Jazavac) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Game Ready Yugoslavia M70" by Jazavac, licensed under CC BY 4.0. The first-person version (see `docs/credits-arms.md`) merged into one mesh, reduced to about 6,000 triangles, maps at 2048. |
| `public/soldiers/guns.glb` (`repeater`) | Modelled from code, through `public/arms/repeater.glb` | Stillfall | MIT | Reduced to 6,000 triangles. |
| `public/soldiers/guns.glb` (`sniper`) | [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62), through `public/arms/sniper.glb` | Mateusz Sadek (Poly Haven) | [CC0](https://polyhaven.com/license) | The first-person version with its longer scope merged into one mesh, reduced to about 6,000 triangles, maps packed at 1024 each. |
| `public/soldiers/guns.glb` (`pistol`) | [Service Pistol](https://polyhaven.com/a/service_pistol), through the Tallyman of [Drowned Shift](https://github.com/marginsystems/drowned-shift) | Mateusz Sadek (Poly Haven); reworked by Margin Systems | [CC0](https://polyhaven.com/license) | Drowned Shift's 3,900 triangle version, maps at 1024. |
| `public/soldiers/guns.glb` (`heavy`) | [Bren Mk1 LMG](https://sketchfab.com/3d-models/bren-mk1-lmg-df74f7e3720d469e8bf425407e7ddc34), through the Foghorn of [Drowned Shift](https://github.com/marginsystems/drowned-shift) | [maximiliaanmaene](https://sketchfab.com/maximiliaanmaene); reworked by Margin Systems | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Bren Mk1 LMG" by maximiliaanmaene, licensed under CC BY 4.0. Drowned Shift rebuilt it to its proportions. Its 3,900 triangle version is used with maps at 1024. |

### Motion

`public/soldiers/motion.bin`. Every clip names its source in the file header.

**Generated motion.** The idles, the walk, run, crouch and sprint cycles, the side and heavy hits and most deaths were generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (Kimodo-SOMA-RP, [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/)), then cut, smoothed, looped, lengthened, mirrored in some cases and fitted to our skeleton. Prompts, seeds and SHA-256 digests of the takes used are in the `kimodo` entry of the file header. NVIDIA does not endorse this product.

**Quaternius.** `Hit_Chest`, `Hit_Head` and `Hit_Knockback` from the [Universal Animation Library](https://quaternius.itch.io/universal-animation-library) and [Universal Animation Library 2](https://quaternius.itch.io/universal-animation-library-2) by Quaternius, CC0 1.0. Retargeted, retimed and, for the back hit, bent.

**Mesh2Motion.** `rifle-reload`, `turn-left-90` and `turn-right-90` from [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) at commit `342da14`, CC0 1.0. Turns retargeted and retimed. The reload keeps only the timing and reach of the take; the gun and hand paths are made here.

## Credits: first-person weapons and arms

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/arms/sniper.glb` | [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62), Poly Haven | Mateusz Sadek | [CC0](https://polyhaven.com/license) | Moved onto game axes and widened 15 percent. Magazine cut free and extended, loose cartridge reused on top of it. Stock scope, rear iron sight, cloth wrap, the long wooden fore-end and the thin barrel removed. Curved edges near the eye subdivided. The star on the cocking piece painted out. The wood is repainted as matte olive composite with a chequered rubber grip, metal and roughness adjusted, ambient occlusion packed in. 4K maps re-encoded as WebP by `tools/arms/sniper.py`. |
| `public/arms/sniper.glb`: the scope, its mounts and its markings, the chassis, heavy barrel, muzzle brake, rails, bipod, cheek riser and recoil pad | Modelled and textured from code in `tools/arms/scope.py`, `tools/arms/chassis.py` and `tools/arms/gear.py` | Stillfall | MIT | None. |
| `public/arms/carbine.glb` | [Game Ready Yugoslavia M70](https://sketchfab.com/3d-models/game-ready-ak-47-4e9ee694cce444848572446bbafa0e4a) (published in Objaverse as "Game Ready AK-47") | [Jazavac](https://sketchfab.com/Jazavac) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Game Ready Yugoslavia M70" by Jazavac, licensed under CC BY 4.0. Rescaled to metres and moved onto game axes. Bolt, trigger and magazine kept as moving parts, hidden recoil spring dropped, one cartridge reused on the magazine, rear notch and front post remodelled, widened 14 percent. Steel and wood maps repainted in object space as worn blued steel and dark walnut, with an invented model stamp, and packed into one atlas by `tools/arms/carbine.py`. A side rail, a ported muzzle brake in place of the slant brake, a recoil pad and a sling loop are modelled from code. The source maps carry no maker marks. |
| `public/arms/repeater.glb` | Modelled and textured from code in `tools/arms/repeater.py`, `tools/arms/forge.py` and `tools/arms/finish.py` | Stillfall | MIT | None. |
| `public/arms/pistol.glb` | [Desert Eagle](https://sketchfab.com/3d-models/desert-eagle-cabde59f5cf24effaf80536e35d04e95) (from Objaverse) | [ELIZION](https://sketchfab.com/ELIZION) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | This work is based on "Desert Eagle" by ELIZION, licensed under CC BY 4.0. `tools/arms/pistol.py` rescales it to metres, moves it onto game axes, widens the slide and barrel and slims the grip. Slide, trigger and magazine move separately and the loose cartridge sits on the magazine. All maker marks, the serial and the grip medallions are painted out and the invented name H-50 Maul is engraved. Steel is refinished as brushed stainless with gunmetal controls and black rubber. The front sight and the sight dots are modelled from code. |
| `public/arms/optics.glb` | Modelled and textured from code in `tools/arms/optics.py` and `tools/arms/gear.py` | Stillfall | MIT | None. |
| `public/arms/fittings.glb` | Modelled and textured from code in `tools/arms/fittings.py`, `tools/arms/forge.py` and `tools/arms/finish.py` | Stillfall | MIT | None. |
| `public/arms/arms.glb` | This work is based on "First-Person Arm & Hand - Fingerless Gloves" (<https://sketchfab.com/3d-models/first-person-arm-hand-fingerless-gloves-1db487dc4cda4c2e93e79e7989eb587d>) by Exactly (<https://sketchfab.com/txyrm70>) licensed under CC-BY-4.0 (<http://creativecommons.org/licenses/by/4.0/>) | Exactly | CC BY 4.0 | The form of the hand and the fine lines of its skin come from there. Drowned Shift made a new net, skeleton, weights and grips, with its own glove, cuff and sleeve. `tools/arms/suit.py` repaints all of it as a rubberised suit sleeve, taped cuff and dark rubber gloves, thickens the fingers slightly and draws in the sleeve at the cuff. |
| `public/arms/arms.glb`: creases under the glove | [Fabric Leather 02](https://polyhaven.com/a/fabric_leather_02) | Rob Tuytel, Poly Haven | CC0 | Only softened creases remain in the normal map. |
| `src/view/arms/hand/`, `spring.ts`, `recoil.ts`, `curve.ts`, `contact.ts`, `ammo.ts`, `drills/pistol.ts` and parts of `reach.ts`, `motion.ts`, `grips.ts`, `feel.ts`, `look.ts` | [Drowned Shift](https://github.com/marginsystems/drowned-shift) at `4463f564` | Margin Systems | MIT | Adapted and trimmed. The notice follows. |

### MIT notice for code from Drowned Shift

Copyright (c) 2026 Margin Systems

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Credits: gadgets

The models below come from the NVIDIA SimReady asset library, revision `c87614185fef57102b9c9dc1d44b5fa7a2a5d844`. They are by NVIDIA and licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The full licence text ships in `public/gadgets/LICENSE-NVIDIA.txt`, and each GLB carries the same notice in its `asset.copyright` field. These models are provided as is, without warranties. Their use here does not imply endorsement by NVIDIA.

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/gadgets/wrench.glb` (Toolbox, variant 0) | [handTool_wrench_monkey_a01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/handTool_wrench_monkey_a01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 118556 to 9000 triangles, reoriented and scaled by 1.85, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/sledge.glb` (Toolbox, variant 1) | [handTool_hammer_sledge_b01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/handTool_hammer_sledge_b01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 520301 to 8999 triangles, reoriented and scaled by 1.87, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/cutters.glb` (Toolbox, variant 2) | [powerTool_cutting_tool_a01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/powerTool_cutting_tool_a01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 39858 to 8999 triangles, reoriented and scaled by 1.88, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/pliers.glb` (Toolbox, variant 3) | [handTool_pliers_combination_a01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/handTool_pliers_combination_a01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 73194 to 9000 triangles, reoriented and scaled by 2.22, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/pan.glb` (Toolbox, variant 4) | [cookware_pan_aged_a01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/cookware_pan_aged_a01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 19574 to 7000 triangles, reoriented and scaled by 0.88, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/driver.glb` (Body of the D-9 Ripper) | [powerTool_impact_wrench_a01](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/powerTool_impact_wrench_a01) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 319941 to 16000 triangles, reoriented and scaled by 1.22, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/gear.glb` (Drive gear on the D-9 Ripper) | [hardware_gear_large_a02](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/hardware_gear_large_a02) | NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Converted from USD to glTF, joined into one rigid mesh, decimated from 21752 to 5000 triangles, reoriented and scaled by 0.75, textures packed and downscaled to 1024x1024 lossy WebP, normal map green channel inverted for glTF. |
| `public/gadgets/ripper.glb`, `public/gadgets/blade.glb` | Modelled and textured from code in `tools/gadgets/ripper.py` | Stillfall | MIT | None. |
| `public/gadgets/grips.json` | Fitted by `tools/gadgets/bake.ts` | Stillfall | MIT | None. |
| `public/arms/arms.glb` (reused) | See `docs/credits-arms.md` | Exactly, Margin Systems | CC BY 4.0, MIT | None beyond those listed there. |
| `tools/gadgets/simready.py`, `tools/gadgets/check_glb.py`, `tools/gadgets/convert_warehouse.py` | https://github.com/marginsystems/threejs-game-rendering (`skills/threejs-simready/scripts`) | Margin Systems | MIT, Copyright (c) 2026 Margin Systems | The first two are unchanged. The converter was rewritten for multi-material tools, decimation and a 1024 atlas. |

Sparks, trails, halos, rings and dust in `src/view/gadgets` are generated in code.
### MIT notice for the SimReady helper scripts

Copyright (c) 2026 Margin Systems

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Credits for hills

The hills add no asset files. Terrain, structures, vegetation, glows and smoke are generated in code by `src/view/world/hills*.ts`.

### Sky, lightning and the broken clock

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| `public/world/sky.webp`, `sky.hdr` | [Cedar Bridge Sunset 1](https://polyhaven.com/a/cedar_bridge_sunset_1), turned, regraded and cleaned by `tools/world/sky.py` | Dario Barresi, Poly Haven | CC0 |
| `public/world/sky.bolt.webp` | Grown by `tools/hills/bolt.py` | made for Stillfall | as the game |
| `public/world/sky.core.webp` | Modelled and rendered by `tools/hills/core.py` with the game's own concrete and steel surfaces, listed in `docs/credits-world.md` | made for Stillfall | as the game |

### Surfaces

The terrain and rock shaders reuse three surfaces that the world already ships in `public/world/surfaces`. See `docs/credits-world.md`.

| Surface | Source | Author | Licence |
| --- | --- | --- | --- |
| `rock` | [cliff_side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden, Dario Barresi | CC0 |
| `steppe` | [dirt_aerial_03](https://polyhaven.com/a/dirt_aerial_03) | Rob Tuytel | CC0 |
| `dirt` | [red_laterite_soil_stones](https://polyhaven.com/a/red_laterite_soil_stones) | Amal Kumar | CC0 |

## Credits for effects

| File | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `public/fx/smoke.webp`, `public/fx/smoke-light.webp`, `public/fx/liquid.webp` | https://github.com/marginsystems/fighting-game (`public/fx/`) | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | None |
| `tools/fx/smoke.py`, `tools/fx/liquid.py` | https://github.com/marginsystems/fighting-game (`src/fx/textures/`) | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | Usage path in the header comment |
| Parts of `src/view/fx/smoke.ts`, `sheets.ts`, `pool.ts`, `textures.ts`, `glsl.ts` | https://github.com/marginsystems/fighting-game (`src/fx/`) | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | Ported to TypeScript and adapted to outdoor light and bullet time |

The flipbooks come from fluid simulations written for that project. Everything else in `src/view/fx` is made for Stillfall: the noise texture, the bullet hole atlas, the bullet and casing meshes and all other shaders are generated in code.

The MIT licence text is the same as in the `LICENSE` file at the root of this repository, with the copyright line "Copyright (c) 2026 Marat Arguinbaev".

## Audio credits

Every third-party recording used in `public/audio/` is CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). The generated sounds and announcer lines in the first two rows were made for this game.
The recordings were processed by `tools/audio/bake.py`, mixed with synthesised layers, loudness matched and encoded to MP3.
All other sound in the bank (the music bed, the hype bed, the bullet time drone, room tone, and layers under the guns, gadgets, confirms, time effects, siren and hum) was synthesised in code for this game.
Some synthesis ideas follow the MIT licensed sound code of Drowned Shift by Margin Systems.

| Source | Author | Licence | Files used | Changes |
| --- | --- | --- | --- | --- |
| ElevenLabs sound effects, generated for this game from the descriptions in `tools/audio/prompts.json` | ElevenLabs | generated for this game | `blade_b_1`, `blade_b_3`, `bonk_1`, `bonk_2`, `bonk_3`, `bonk_4`, `bonk_pan_1`, `bonk_pan_2`, `boom`, `boss_1`, `braam_2`, `braam_3`, `cannon_1`, `cannon_2`, `cannon_3`, `cannon_4`, `cannon_b_1`, `cannon_b_2`, `cannon_b_3`, `cannon_tail_1`, `cannon_tail_2`, `carbine_body_1`, `carbine_body_2`, `carbine_body_3`, `carbine_tail_2`, `cine_fly_2`, `cine_hold`, `cine_launch_2`, `cine_off_1`, `cine_off_2`, `clash_1`, `clash_2`, `clash_3`, `crisp_1`, `crisp_2`, `crisp_3`, `crisp_b_2`, `crisp_b_3`, `crowd_1`, `crowd_2`, `crunch_1`, `crunch_2`, `crunch_3`, `cymbal_1`, `cymbal_2`, `explode_1`, `explode_2`, `explode_3`, `fly_b`, `glass_1`, `glass_2`, `glass_3`, `hammer_b_1`, `hammer_b_2`, `head_1`, `head_2`, `head_3`, `heart`, `hum`, `kill_1`, `kill_2`, `kill_3`, `lose_b`, `marker_2`, `marker_3`, `mech_1`, `pierce_2`, `pistol_tail`, `rain`, `reload_b_1`, `reload_b_2`, `roof`, `saw_draw_1`, `saw_draw_2`, `saw_fire_1`, `saw_fire_2`, `saw_fire_3`, `saw_grind_1`, `saw_grind_2`, `saw_ricochet_1`, `saw_ricochet_2`, `saw_ricochet_3`, `saw_rip_1`, `saw_rip_2`, `saw_rip_3`, `saw_whir_1`, `saw_whir_2`, `saw_whir_3`, `slam_1`, `slam_2`, `slow_in_b_1`, `slow_in_b_2`, `slow_off_1`, `slow_off_2`, `slow_on_1`, `slow_on_2`, `slow_out_b_1`, `slow_out_b_2`, `sniper_b`, `sniper_body_1`, `sniper_body_2`, `sniper_tail_1`, `sniper_tail_2`, `start_b`, `swish_b`, `throw_big_2`, `thunder_1`, `thunder_2`, `tool_big_1`, `tool_big_2`, `tool_draw_1`, `tool_draw_2`, `tool_pliers_2`, `tool_wrench_1`, `tool_wrench_2`, `toolbox_1`, `toolbox_b_1`, `ui_click`, `ui_streak`, `visor_1`, `visor_2`, `whiz_1`, `whiz_2`, `whiz_3`, `whiz_4`, `whoosh_3`, `win_b` | Trimmed, band balanced, filtered and layered into time effects, hit and kill confirms, clash, pierce, boss arrival, UI stingers, heartbeat, gun bodies and tails, saw launcher and thrown tools, explosions, whizzes, glass, rain, thunder and hum |
| ElevenLabs text to speech, generated for this game from the script in `tools/audio/lines.json` with the library voice "Xavier - Dominating, Metalic Announcer" and the `eleven_multilingual_v2` model (`eleven_v3` for First blood) | ElevenLabs | generated for this game | `vo_bank_2`, `vo_blast_1`, `vo_blast_2`, `vo_boss_1`, `vo_boss_2`, `vo_chain2_1`, `vo_chain2_2`, `vo_chain2_3`, `vo_chain3_1`, `vo_chain3_2`, `vo_chain3_3`, `vo_chain4_1`, `vo_chain4_2`, `vo_chain4_3`, `vo_chain5_1`, `vo_chain5_2`, `vo_chain5_3`, `vo_chain6_1`, `vo_chain6_2`, `vo_chain6_3`, `vo_clash_2`, `vo_clash_3`, `vo_clash_4`, `vo_clash_6`, `vo_first_16`, `vo_first_17`, `vo_glass_1`, `vo_glass_2`, `vo_head_1`, `vo_head_2`, `vo_head_3`, `vo_long_1`, `vo_long_2`, `vo_lose_1`, `vo_lose_2`, `vo_saw_1`, `vo_saw_3`, `vo_saw_4`, `vo_saw_6`, `vo_slowed_1`, `vo_slowed_2`, `vo_slowed_3`, `vo_slowed_4`, `vo_start_1`, `vo_start_4`, `vo_streak10_1`, `vo_streak10_2`, `vo_streak10_3`, `vo_streak5_1`, `vo_streak5_2`, `vo_tools_10`, `vo_tools_2`, `vo_tools_3`, `vo_tools_5`, `vo_tools_6`, `vo_tools_7`, `vo_warn_2`, `vo_warn_4`, `vo_warn_5`, `vo_win_1`, `vo_win_2` | Trimmed, equalised, compressed and given a short arena reverb for the announcer |
| [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library), raw tracks from [archive.org](https://archive.org/details/the-free-firearm-sound-effects-library-by-still-north-media) | Still North Media: Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 1.0 | See the track list below | Single shots and mechanism clicks cut to mono, compressed, pitched, layered with synthesised body and convolved tails |
| [Amb Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1) | kresiek-the-furry | CC0 1.0 | `amb_rain_loop_1.ogg` | 20 s excerpt from 20 s, filtered, mixed with the second rain recording, crossfaded into a loop |
| [Amb Rain Loop 2](https://opengameart.org/content/amb-rain-loop-2) | kresiek-the-furry | CC0 1.0 | `amb_rain2.ogg` | Excerpts from 5 s and 70 s, filtered, mixed into the outdoor rain and the muffled roof rain loops |
| [Rain + Long Thunder](https://opengameart.org/content/rain-long-thunder) | WuxiaScrub | CC0 1.0 | `rain-thunder.ogg` | An excerpt from 20.8 s low-passed and layered with synthesised rumble, and one from 24 s (`storm` in `tools/audio/gen.py`) levelled into the distant storm loop. The excerpt from 25 s in `tools/audio/air.py` is only a fallback |
| [Wind Whoosh Loop](https://opengameart.org/content/wind-whoosh-loop) | sketchman3 | CC0 1.0 | `wind woosh loop.ogg` | Tiled, filtered and mixed with synthesised gusts into a 14 s loop |
| [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 1.0 | `bfh1_breaking_02`, `bfh1_breaking_03`, `bfh1_falling_01`, `bfh1_falling_04`, `bfh1_glass_breaking_01`, `bfh1_glass_breaking_02`, `bfh1_glass_breaking_03`, `bfh1_glass_breaking_05`, `bfh1_glass_breaking_06`, `bfh1_glass_falling_01`, `bfh1_glass_falling_02`, `bfh1_glass_falling_03`, `bfh1_glass_falling_04`, `bfh1_glass_hit_01`, `bfh1_glass_hit_02`, `bfh1_hit_02`, `bfh1_hit_03`, `bfh1_hit_07`, `bfh1_hit_08`, `bfh1_metal_falling_01`, `bfh1_metal_falling_02`, `bfh1_metal_hit_02`, `bfh1_metal_hit_04`, `bfh1_metal_hit_05`, `bfh1_metal_hit_06`, `bfh1_rock_breaking_01`, `bfh1_rock_breaking_03`, `bfh1_rock_falling_01`, `bfh1_rock_falling_02`, `bfh1_rock_falling_03`, `bfh1_rock_falling_04`, `bfh1_rock_falling_05`, `bfh1_rock_falling_06`, `bfh1_rock_falling_08`, `bfh1_rock_hit_01`, `bfh1_wood_breaking_01`, `bfh1_wood_breaking_04`, `bfh1_wood_hit_01`, `bfh1_wood_hit_03` | Trimmed, pitched, filtered and layered into impacts, footsteps, glass shatter, explosion debris and body falls |
| [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | rubberduck | CC0 1.0 | `keys_02`, `keys_03`, `metal_sheet_01`, `metal_sheet_02`, `metal_sheet_05`, `tools_05`, `tools_08`, `wood_cracking_02`, `wood_cracking_04`, `wood_falling_05`, `wood_hammer_01`, `wood_hammer_02`, `wood_hit_01`, `wood_hit_03`, `wood_hit_04`, `wood_hit_07`, `wood_hit_08` | Trimmed, pitched, filtered and layered into wood and metal impacts and steps, headshot confirm, debris and gear rattle |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | rubberduck | CC0 1.0 | `hit_04`, `metal_01`, `metal_03`, `switch_01`, `tools_05` | Trimmed, pitched, filtered and layered into armor and flesh impacts, body falls and UI clicks. `switch_02` is read only by the fallback recipes in `tools/audio/feel.py` and is not in the shipped bank |
| [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) | rubberduck | CC0 1.0 | `sfx100v2_footstep_01`, `sfx100v2_footstep_02`, `sfx100v2_footstep_wet_01`, `sfx100v2_footstep_wet_02`, `sfx100v2_footstep_wet_03`, `sfx100v2_footstep_wood_01`, `sfx100v2_footstep_wood_02`, `sfx100v2_footstep_wood_03`, `sfx100v2_footstep_wood_04`, `sfx100v2_glass_01`, `sfx100v2_glass_05`, `sfx100v2_glass_06`, `sfx100v2_hit_02`, `sfx100v2_metal_hit_01`, `sfx100v2_stones_01`, `sfx100v2_stones_02`, `sfx100v2_stones_03`, `sfx100v2_switch_01`, `sfx100v2_wood_hit_03` | Trimmed, pitched, filtered and layered into footsteps, impacts and hit confirms. `sfx100v2_thunder_01` is read only by the fallback recipe in `tools/audio/air.py` and is not in the shipped bank |
| [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | rubberduck | CC0 1.0 | `slime_04`, `slime_10`, `slime_15`, `slime_16`, `splash_02`, `splash_03`, `splash_06`, `splash_09`, `splash_10`, `splash_12`, `splash_14`, `splash_15` | Trimmed, pitched, filtered and layered into water and flesh impacts and steps |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | CC0 1.0 | `bang_07`, `bang_09`, `cannon_02` | Pitched and layered into explosions, the hand cannon and kill confirms |
| [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | Kenney (kenney.nl) | CC0 1.0 | `cloth1`, `cloth2`, `cloth3`, `cloth4`, `clothBelt`, `clothBelt2`, `dropLeather`, `footstep00`, `footstep01`, `footstep02`, `footstep03`, `footstep04`, `footstep05`, `footstep06`, `footstep07`, `footstep08`, `footstep09`, `handleSmallLeather` | Trimmed, pitched, filtered and layered into footsteps, landing, cloth handling, weapon draws and body falls |
| [Sci-Fi Sounds](https://opengameart.org/content/sci-fi-sounds) | Kenney (kenney.nl) | CC0 1.0 | `explosionCrunch_001`, `explosionCrunch_002`, `explosionCrunch_003`, `lowFrequency_explosion_001` | Pitched and layered under explosions, kill confirms and the bullet time drop |
| [20 Sword Sound Effects (Attacks and Clashes)](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes) | StarNinjas | CC0 1.0 | `sword_clash.2`, `sword_clash.4`, `sword_clash.8` | Pitched down, filtered and layered into the clash ring |
| [Metal Impact Sounds](https://opengameart.org/content/metal-impact-sounds) | Brian MacIntosh (BMacZero) | CC0 1.0 | `bing1`, `clink1`, `clink2`, `clink3` | Pitched, trimmed and layered into casings, headshot confirm and clash |

### Firearm tracks

Names are those of the recordings in `Raw Master Tracks.zip`. They do not appear in the game.

| Track | Recording | Content |
| --- | --- | --- |
| `A_3.wav` | 1911 | detatch empty mag |
| `A_4.wav` | 1911 | insert loaded mag |
| `A_17.wav` | 1911 | drop slide loaded mag |
| `A_19.wav` | 1911 | dry fire |
| `A_31.wav` | 1911 | safety off |
| `A_34.wav` | 1911 | gunshot, mid distance, front of shooter |
| `A_36.wav` | 1911 | gunshot, behind shooter |
| `A_39.wav` | 1911 | gunshot, far distance, front of shooter |
| `A_41.wav` | 1911 | gunshot, near distance, front of shooter |
| `A_42.wav` | 1911 | gunshot, near distance, front of shooter |
| `B_1.wav` | 1917 | bolt up |
| `B_3.wav` | 1917 | bolt back loaded mag |
| `B_5.wav` | 1917 | bolt forward loaded mag |
| `B_6.wav` | 1917 | bolt down |
| `B_9.wav` | 1917 | dry fire |
| `B_16.wav` | 1917 | gunshot, mid distance, front of shooter |
| `B_18.wav` | 1917 | gunshot, behind shooter |
| `B_21.wav` | 1917 | gunshot, far distance, front of shooter |
| `B_23.wav` | 1917 | gunshot, near distance, front of shooter |
| `B_24.wav` | 1917 | gunshot, near distance, front of shooter |
| `C_7.wav` | AK-47 | dry fire |
| `C_10.wav` | AK-47 | insert empty mag |
| `C_11.wav` | AK-47 | detach empty mag |
| `C_12.wav` | AK-47 | pull slide empty mag |
| `C_13.wav` | AK-47 | release slide empty mag |
| `C_25.wav` | AK-47 | gunshot, near distance, front of shooter |
| `D_3.wav` | AR-15 | detach empty mag |
| `D_4.wav` | AR-15 | insert loaded mag |
| `D_6.wav` | AR-15 | pull back bolt no mag |
| `D_13.wav` | AR-15 | drop bolt loaded |
| `D_16.wav` | AR-15 | dry fire |
| `D_20.wav` | AR-15 | safety off |
| `D_24.wav` | AR-15 | gunshot, mid distance, front of shooter |
| `D_25.wav` | AR-15 | gunshot, far distance, front of shooter |
| `D_27.wav` | AR-15 | gunshot, behind shooter |
| `D_31.wav` | AR-15 | gunshot, near distance, front of shooter |
| `D_32.wav` | AR-15 | gunshot, near distance, front of shooter |
| `K_16.wav` | Model 12 | gunshot, far distance, front of shooter |
| `K_20.wav` | Model 12 | gunshot, near distance, front of shooter |
| `K_22.wav` | Model 12 | gunshot, near distance, front of shooter |
| `W_3.wav` | Tikka | detach unloaded mag |
| `W_4.wav` | Tikka | insert loaded mag |
| `W_23.wav` | Tikka | gunshot, far distance, front of shooter |
| `W_24.wav` | Tikka | gunshot, mid distance, front of shooter |
| `W_26.wav` | Tikka | gunshot, behind shooter |
| `W_27.wav` | Tikka | gunshot, near distance, front of shooter |
| `W_29.wav` | Tikka | gunshot, near distance, front of shooter |

## Fonts

`public/ui/saira.woff2` is [Saira](https://fonts.google.com/specimen/Saira), Copyright 2020 The Saira Project Authors, under the [SIL Open Font License 1.1](https://openfontlicense.org). The license text is in `public/ui/saira-ofl.txt`.

`public/ui/archivo.woff2` is [Archivo](https://fonts.google.com/specimen/Archivo), Copyright 2020 The Archivo Project Authors, under the SIL Open Font License 1.1. The license text is in `public/ui/archivo-ofl.txt`.

## Code

The project setup comes from the strict TypeScript starter of the [Three.js rendering kit](https://github.com/marginsystems/threejs-game-rendering), MIT, Copyright (c) 2026 Margin Systems. [Three.js](https://threejs.org) and the meshoptimizer decoder are MIT licensed.

## Armory credits

`public/armory/bench.webp` is rendered by `tools/armory/backdrop.py`. The brass wheels and the light are made in the script. Everything else in the picture comes from [Poly Haven](https://polyhaven.com) under CC0:

- Textures: `wood_table_worn`, `plastered_wall_04`
- Models: `mantel_clock_01`, `alarm_clock_01`, `bench_vice_01`, `pocket_watch`, `vintage_pocket_watch`, `magnifying_glass_01`, `small_oil_can_01`, `brass_goblets`, `brass_vase_03`

## Wildlife

[Ultimate Animated Animals](https://quaternius.com/packs/ultimateanimatedanimals.html) by Quaternius supplies the wolf mesh, 51-joint rig and five actions under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The inputs came from [The Lost Storm's wolf](https://github.com/marginsystems/the-lost-storm/blob/2ead84dc5b2a1d4738edce5d62eb29b31c3ac971/public/models/creatures/wolf.glb) and its [animation files](https://github.com/marginsystems/the-lost-storm/tree/2ead84dc5b2a1d4738edce5d62eb29b31c3ac971/public/models/animations/wolf).

For `public/wildlife/wolf.glb`, Stillfall combined the actions on the same skeleton, softened the normals, added amber irises and 4,775 skinned tufts and painted the coat with vertex colour and generated 1024² base colour, tangent-space normal and roughness maps. The finished wolf has 6,961 triangles. The three smaller copies in `assets/half` use the same process as the soldiers.
