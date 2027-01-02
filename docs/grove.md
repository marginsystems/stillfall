# The Blackbriar wood

The oaks on the map are the ones recorded in the level. Their centres drive collision, the Cycles canopy proxies, the airborne light field and the visible trees. Keep the trunk origins fixed. Moving one means regenerating the level and baking it again. Small plants have no collision.

The floor and the understory read the same 0.5 m field. Oak crowns put leaf litter and contact shade on the ground. Male ferns favour that shade, dogwood grows in small groups at its edge, and clearings grow meadow grass and patches of buttercups. A shared dry patch shifts the colour of foliage and turf together. Trails, paving, rooms, cover, spawn points and puddles reserve bare ground. The mesh remains flat at y = 0. The rain, water reflection and baked floor lighting use the same projection as Meridian.

## Assets

The ten model files in `public/world/grove` are unchanged meshopt GLBs from the MIT [Greenery sampler](https://gamedevkits.com/greenery). They use the extension `.bin` because the game's ordinary GLB build step repacks models with embedded WebP images. Greenery keeps the textures separate and shares them between variants. See `docs/credits-world.md` and the notices in the grove folder.

| Plant | Models | Near / middle / far triangles | Colour and normal | Occlusion, roughness and transmission |
| --- | --- | --- | --- | --- |
| English oak | oak-1, oak-2 | 19,326 / 5,702 / 1,454 and 19,202 / 5,426 / 1,462 | 2048 × 2048 | 1024 × 1024 |
| Dogwood | dogwood-3 | 2,160 / 596 / 98 | 2048 × 2048 | 1024 × 1024 |
| Male fern | male-fern-1, male-fern-2 | 512 / 104 / 36 and 416 / 80 / 28 | 2048 × 2048 | 1024 × 1024 |
| Meadow grass | meadow-grass-1, -2, -3 | 108–144 / 48–64 / 14–20 | 2048 × 1536 | 1024 × 768 |
| Buttercup | buttercup-1, -2 | 30 / 20 / 6 and 48 / 28 / 8 | 2048 × 1024 | 1024 × 512 |

The oak and dogwood bark sets use 1024 × 1024 for all three maps. The ground has two 2048 × 2048 layers. Meadow tiles repeat at 2 m and litter at 1.5 m. The third channel of the ground data holds height. The sampler stores sRGB colour and linear normal and surface data in KTX2 files with their mip chains. The shader also decodes the model's per-vertex tint, occlusion and four wind weights. Branches and leaf cards move on the simulation clock, including in shadow passes. The lights combine live sun, shadows, transmitted light and world-space directional probes.

## Rebuild

Run `node tools/world/woodland.ts path/to/free/kit` with the Greenery v2 sampler directory containing `catalog.json`, `maps` and `models`. The tool checks the free flag for each species, copies the selected meshes and textures, and extracts the meadow and litter slices of each ETC1S array without re-encoding. It retains the shared compression tables. The Basis Universal decoder in `basis/` is the Three.js r180 version. Keep its notices and the kit license alongside it.

Run `node --test test/grove.test.ts` for clearance. Check the relay approach, the west trail and the view east of the bridge in motion with a scope and without. Test the shadows at the roots and check that stopped time also arrests the canopy.
