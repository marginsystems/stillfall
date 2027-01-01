# Audio credits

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

## Firearm tracks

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
