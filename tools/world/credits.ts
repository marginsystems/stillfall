import { writeFileSync } from 'node:fs'
import type { PropLibrary, SkyInfo, SurfaceInfo } from '../../src/view/world/format.ts'
import { OUT, readJson } from './level.ts'

const surfaces = readJson<Record<string, SurfaceInfo>>(`${OUT}/surfaces.json`)
const lib = readJson<PropLibrary>(`${OUT}/props.json`)
const sky = readJson<SkyInfo>(`${OUT}/sky.json`)
const link = (a: string): string => `[${a}](https://polyhaven.com/a/${a})`
const source = ({ asset, authors }: SurfaceInfo): string =>
  authors[0] === 'ambientCG' ? `[${asset}](https://ambientcg.com/view?id=${asset})` : link(asset)
const own = Object.keys(surfaces).filter((k) => surfaces[k].authors[0] === 'Stillfall')

const lines = [
  '# World credits',
  '',
  'Except for the Greenery kit, third-party models and textures in `public/world/` come from [Poly Haven](https://polyhaven.com/license) or [ambientCG](https://docs.ambientcg.com/license/) under CC0 1.0.',
  'The [Greenery free sampler](https://gamedevkits.com/greenery) by Mergestorm, Inc. supplies the English oak, dogwood, male fern, meadow grass and buttercup meshes and textures in `public/world/grove/`, plus meadow and litter ground layers. The kit uses the MIT license in `grove/MIT.txt`. The original CC0 photo and scan credits ship in `grove/credits.json`. Three.js and meshoptimizer use MIT. The Basis Universal transcoder uses Apache 2.0. Their licenses ship beside the kit.',
  'All other content in `public/world` (architecture, terrain, the breached core, signs, posters, decals, foliage cards, facade details, baked light and light probes) was generated for this project by the scripts in `tools/world`.',
  'Lettering in `decals.webp` was rasterised with the DejaVu Sans Bold font (Bitstream Vera licence, which permits use in images). No font file is shipped.',
  '',
  '## Sky',
  '',
  '| File | Source | Author | Licence | Changes |',
  '| --- | --- | --- | --- | --- |',
  `| \`sky.webp\`, \`sky.hdr\` | ${link(sky.asset)} | Dario Barresi | CC0 | Mirrored and turned, sun lifted to 18 degrees, sun disc and skyline removed, cloud relief strengthened, violet cast taken out, re-encoded |`,
  '',
  '## Surfaces',
  '',
  'Changes for every surface: colour graded toward the game palette, large-scale variation reduced, part of the occlusion folded into colour, normal x, y and remapped roughness packed into one map, re-encoded.',
  '',
  '| File | Source | Author | Licence |',
  '| --- | --- | --- | --- |',
  ...Object.entries(surfaces)
    .filter(([k]) => !own.includes(k))
    .map(
      ([k, s]) =>
        `| \`surfaces/${k}_c.webp\`, \`surfaces/${k}_d.jpg\` (${s.size} px) | ${source(s)} | ${s.authors.join(', ')} | CC0 |`,
    ),
  '',
  '## Clocks, leaves and papers',
  '',
  `\`dial_c.webp\`, \`dial_d.jpg\` and the surfaces ${own.map((k) => `\`${k}\``).join(' and ')} are painted by \`tools/world/dial.py\`, \`litter.webp\` by \`tools/world/litter.py\`. Nothing in them comes from a photo or from another work.`,
  'Lettering was rasterised with the STIX fonts (SIL Open Font License 1.1) and DejaVu Sans Bold (Bitstream Vera licence), which ship with matplotlib. No font file is shipped.',
  'Clock cases, hands, brackets, kerb stones, rubble and loose roof sheets are built in code by `src/view/world/clock*.ts` and `dress*.ts`.',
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
