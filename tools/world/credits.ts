import { writeFileSync } from 'node:fs'
import type { PropLibrary, SkyInfo, SurfaceInfo } from '../../src/view/world/format.ts'
import { OUT, readJson } from './level.ts'

const surfaces = readJson<Record<string, SurfaceInfo>>(`${OUT}/surfaces.json`)
const lib = readJson<PropLibrary>(`${OUT}/props.json`)
const sky = readJson<SkyInfo>(`${OUT}/sky.json`)
const link = (a: string): string => `[${a}](https://polyhaven.com/a/${a})`

const lines = [
  '# World credits',
  '',
  'Every third-party asset in `public/world` comes from [Poly Haven](https://polyhaven.com) and is released under [CC0 1.0](https://polyhaven.com/license).',
  'All other content in `public/world` (architecture, terrain, the breached core, signs, posters, decals, foliage cards, facade details, baked light and light probes) was generated for this project by the scripts in `tools/world`.',
  'Lettering in `decals.webp` was rasterised with the DejaVu Sans Bold font (Bitstream Vera licence, which permits use in images). No font file is shipped.',
  '',
  '## Sky',
  '',
  '| File | Source | Author | Licence | Changes |',
  '| --- | --- | --- | --- | --- |',
  `| \`sky.jpg\`, \`sky.hdr\` | ${link(sky.asset)} | Greg Zaal, Jarod Guest | CC0 | Sun disc replaced, panorama mirrored and rotated, sun lifted from 12.9 to 18 degrees, colour graded, lower half replaced, re-encoded |`,
  '',
  '## Surfaces',
  '',
  'Changes for every surface: colour graded toward the game palette, large-scale variation reduced, part of the occlusion folded into colour, normal x, y and remapped roughness packed into one map, re-encoded.',
  '',
  '| File | Source | Author | Licence |',
  '| --- | --- | --- | --- |',
  ...Object.entries(surfaces).map(
    ([k, s]) =>
      `| \`surfaces/${k}_c.webp\`, \`surfaces/${k}_d.jpg\` (${s.size} px) | ${link(s.asset)} | ${s.authors.join(', ')} | CC0 |`,
  ),
  '',
  '## Props',
  '',
  'Geometry lives in `props.bin` and textures in the shared sheets under `props/`. Changes: parts merged, origin moved to the base centre, triangles reduced, geometry quantized, textures resized and packed.',
  '',
  '| Name in `props.json` | Source | Author | Licence | Triangles |',
  '| --- | --- | --- | --- | --- |',
  ...Object.entries(lib.props).map(
    ([k, p]) => `| ${k} | ${link(p.asset)} | ${p.authors.join(', ')} | CC0 | ${p.before} to ${p.tris} |`,
  ),
  '',
]
writeFileSync('docs/credits-world.md', lines.join('\n'))
