# Credits for effects

| File                                                                              | Source                                                              | Author           | Licence                                  | Changes                                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| `public/fx/smoke.webp`, `public/fx/smoke-light.webp`, `public/fx/liquid.webp`     | https://github.com/marginsystems/fighting-game (`public/fx/`)       | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | None                                                              |
| `tools/fx/smoke.py`, `tools/fx/liquid.py`                                         | https://github.com/marginsystems/fighting-game (`src/fx/textures/`) | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | Usage path in the header comment                                  |
| Parts of `src/view/fx/smoke.ts`, `sheets.ts`, `pool.ts`, `textures.ts`, `glsl.ts` | https://github.com/marginsystems/fighting-game (`src/fx/`)          | Marat Arguinbaev | MIT, Copyright (c) 2026 Marat Arguinbaev | Ported to TypeScript and adapted to outdoor light and bullet time |

The flipbooks come from fluid simulations written for that project. Everything else in `src/view/fx` is made for Stillfall: the noise texture, the bullet hole atlas, the bullet and casing meshes, the clock parts of the kill burst with their brass, steel, enamel and glass, the painted dial and all other shaders are generated in code. The numerals on the dial are drawn with the Georgia or Times New Roman of the player's own computer, no font file is shipped.

The MIT licence text is the same as in the `LICENSE` file at the root of this repository, with the copyright line "Copyright (c) 2026 Marat Arguinbaev".
