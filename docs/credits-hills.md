# Credits for hills

The hills add no asset files. Terrain, structures, vegetation, glows and smoke are generated in code by `src/view/world/hills*.ts`.

## Sky, lightning and the broken clock

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| `public/world/sky.webp`, `sky.hdr` | [Cedar Bridge Sunset 1](https://polyhaven.com/a/cedar_bridge_sunset_1), turned, regraded and cleaned by `tools/world/sky.py` | Dario Barresi, Poly Haven | CC0 |
| `public/world/sky.bolt.webp` | Grown by `tools/hills/bolt.py` | made for Stillfall | as the game |
| `public/world/sky.core.webp` | Modelled and rendered by `tools/hills/core.py` with the game's own concrete and steel surfaces, listed in `docs/credits-world.md` | made for Stillfall | as the game |

## Surfaces

The terrain and rock shaders reuse three surfaces that the world already ships in `public/world/surfaces`. See `docs/credits-world.md`.

| Surface | Source | Author | Licence |
| --- | --- | --- | --- |
| `rock` | [cliff_side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden, Dario Barresi | CC0 |
| `steppe` | [dirt_aerial_03](https://polyhaven.com/a/dirt_aerial_03) | Rob Tuytel | CC0 |
| `dirt` | [red_laterite_soil_stones](https://polyhaven.com/a/red_laterite_soil_stones) | Amal Kumar | CC0 |
