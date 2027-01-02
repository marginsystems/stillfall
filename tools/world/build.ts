import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { GROUND_HALF } from '../../src/view/world/format.ts'
import type { MeshInfo, SceneInfo, SurfaceInfo } from '../../src/view/world/format.ts'
import { beyond } from './beyond.ts'
import { worldProblems } from './checks.ts'
import { CORE } from '../../src/view/world/land.ts'
import { compose, OUT as BASE, readJson } from './level.ts'
import type { World } from './level.ts'
import { LAYER_NAMES } from './looks.ts'
import { clamp, fbm, smooth } from './math.ts'
import type { Batch } from './mesh.ts'
import { Blob, decalBatch, leafBatch, lightUv, packAtlas, split, writeMesh } from './pack.ts'
import { shots } from './shots.ts'

const wood = process.argv.includes('--blackbriar')
const OUT = wood ? BASE + '/blackbriar' : BASE
const work = wood ? 'work/bake/blackbriar' : 'work/bake'
mkdirSync(OUT, { recursive: true })
const ATLAS = Number(process.argv.slice(2).find((arg) => arg !== '--blackbriar') ?? 4096)
const INDOOR = 36
const OUTDOOR = 14
const MASK = 1024

function groundMask(w: World): Uint8Array {
  const out = new Uint8Array(MASK * MASK * 4)
  const inside = (b: number[], x: number, z: number): number => Math.min(x - b[0], b[2] - x, z - b[1], b[3] - z)
  for (let j = 0; j < MASK; j++)
    for (let i = 0; i < MASK; i++) {
      const x = ((i + 0.5) / MASK) * 2 * GROUND_HALF - GROUND_HALF
      const z = ((j + 0.5) / MASK) * 2 * GROUND_HALF - GROUND_HALF
      const n = fbm(x * 0.35, z * 0.35, 3) - 0.5
      const m = fbm(x * 0.08, z * 0.08, 9) - 0.5
      let road = 0
      let pave = 0
      let track = 0
      for (const p of w.site.paint) {
        const d = inside(p.box, x, z)
        if (d < -4) continue
        if (p.kind === 'road') road = Math.max(road, smooth(-0.3, 0.5, d + n * 1.6))
        else if (p.kind === 'pave') pave = Math.max(pave, smooth(-0.2, 0.4, d + n * 1.2))
        else if (p.kind === 'yard') pave = Math.max(pave, smooth(0, 1.5, d + n * 3 + m * 3) * 0.95)
        else track = Math.max(track, smooth(-1.5, 1.5, d + n * 3))
      }
      const wear = smooth(0.12, 0.3, fbm(x * 0.12, z * 0.12, 21) - 0.5 + 0.1)
      road *= 1 - wear * 0.8 * smooth(1, 4, Math.abs(x))
      let pool = 0
      for (const p of w.level.puddles) {
        const dx = (x - p.x) / p.rx
        const dz = (z - p.z) / p.rz
        if (Math.abs(dx) > 2.5 || Math.abs(dz) > 2.5) continue
        const r = Math.hypot(dx, dz) + n * 0.7
        pool = Math.max(pool, clamp(1 - (r - 0.55) / 1.3))
      }
      const o = (j * MASK + i) * 4
      out[o] = road * 255
      out[o + 1] = pave * 255
      out[o + 2] = pool * 255
      out[o + 3] = track * 255
    }
  return out
}

const w = compose(wood)
const problems = worldProblems(w)
for (const p of problems) console.log('problem:', p)
for (const d of w.dropped) console.log('dropped', d.kind, d.at.join(','))
if (!wood) shots(w)
else if (problems.length) throw Error('Blackbriar placement failed')
beyond(w.site)
const { site } = w
const surfaces = readJson<Record<string, SurfaceInfo>>(`${BASE}/surfaces.json`)
const atlas = ATLAS
const charts = site.g.charts
const outer = charts.map((c) => c.density)
let outside = OUTDOOR / 0.45
let packed = packAtlas(charts, atlas, INDOOR)
for (let i = 0; i < 12; i++) {
  charts.forEach((c, k) => {
    if (c.room < 0) c.density = (Math.min(outer[k], 0.6) * outside) / INDOOR
  })
  packed = packAtlas(charts, atlas, INDOOR)
  if (packed.density >= INDOOR - 0.01) break
  outside *= 0.9
}
const { slots, density } = packed
const B = site.g.batches
const lm = lightUv(B.map, site.g.charts, slots, atlas)

const groupOf =
  (b: Batch) =>
  (i: number): number => {
    const x = b.pos[i * 3]
    const z = b.pos[i * 3 + 2]
    if (b.info[i * 4 + 1] > 0)
      return site.groups.findIndex((g) => x > g[0] - 0.5 && x < g[3] + 0.5 && z > g[2] - 0.5 && z < g[5] + 0.5)
    return -1 - ((x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)) * 10 - (Math.max(Math.abs(x), Math.abs(z)) > 72 ? 100 : 0)
  }

const blob = new Blob()
const meshes: MeshInfo[] = []
const emit = (kind: MeshInfo['kind'], b: Batch, l: Float32Array | null, whole = false): void => {
  if (!b.index.length) return
  if (whole) {
    meshes.push(writeMesh(blob, kind, -1, b, l))
    return
  }
  for (const [g, part] of [...split(b, l, groupOf(b))].sort((a, c) => a[0] - c[0]))
    meshes.push(writeMesh(blob, kind, g, part.b, part.lm))
}
emit('map', B.map, lm, true)
emit('probe', B.probe, null)
emit('far', B.far, null, true)
emit('glow', B.glow, null, true)
emit('decal', decalBatch(site.decals), null)
emit('leaf', leafBatch(site.leaves), null)

const geo = blob.bytes()
const stamp = createHash('sha1')
  .update(geo)
  .update(JSON.stringify([site.lamps, site.props, w.sky.sun, ...(wood ? [w.level.oaks] : [])]))
  .digest('hex')
  .slice(0, 12)
const scene: SceneInfo = {
  stamp,
  layers: LAYER_NAMES,
  atlas,
  density: +density.toFixed(2),
  meshes,
  props: site.props,
  zones: site.zones,
  groups: site.groups,
  ground: { half: GROUND_HALF, size: MASK },
  core: CORE,
  shots: site.shots,
}
writeFileSync(`${OUT}/level.json`, JSON.stringify(w.level))
writeFileSync(`${OUT}/scene.json`, JSON.stringify(scene))
writeFileSync(`${OUT}/scene.bin`, deflateSync(geo, { level: 9 }))
writeFileSync(`${OUT}/ground.bin`, deflateSync(groundMask(w), { level: 9 }))
writeFileSync(
  `${OUT}/manifest.json`,
  JSON.stringify({
    buildings: site.buildings,
    doors: site.doors,
    things: site.things.map((t) => [t.label, t.family, t.support, t.on, t.solid, ...t.box]),
  }),
)

mkdirSync(work, { recursive: true })
const bake = new Blob()
const albedo = (b: Batch): Float32Array => {
  const out = new Float32Array(b.pos.length)
  for (let i = 0; i < b.pos.length / 3; i++) {
    const mean = surfaces[LAYER_NAMES[b.info[i * 4]]].mean
    for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.min(0.8, mean[k] * b.tint[i * 4 + k])
  }
  return out
}
const castIdx: number[] = []
for (let t = 0; t < B.probe.index.length; t += 3)
  if (B.probe.info[B.probe.index[t] * 4 + 3]) castIdx.push(B.probe.index[t], B.probe.index[t + 1], B.probe.index[t + 2])
const part = (b: Batch, idx: number[], l: Float32Array | null): Record<string, number> => ({
  vertices: b.pos.length / 3,
  count: idx.length,
  pos: bake.put(new Float32Array(b.pos)),
  nor: bake.put(new Float32Array(b.nor)),
  albedo: bake.put(albedo(b)),
  idx: bake.put(new Uint32Array(idx)),
  lm: l ? bake.put(l) : -1,
})
const head = {
  stamp,
  atlas,
  density,
  slots,
  oaks: w.level.oaks,
  rooms: charts.map((c) => c.room),
  outdoor: (outside * 0.45 * density) / INDOOR,
  moods: site.moods,
  portals: site.portals,
  buildings: site.buildings.map((b) => ({ name: b.name, box: b.box })),
  furniture: site.things.filter((t) => (t.family === 'furniture' || t.family === 'prop') && t.blocks).map((t) => t.box),
  ground: GROUND_HALF,
  map: part(B.map, B.map.index, lm),
  cast: part(B.probe, castIdx, null),
  zones: site.zones,
  lamps: site.lamps,
  props: site.props.filter((p) => p.group !== -2 && p.hazard === undefined),
  blockers: site.solids
    .filter((s, i) => site.owners[i] < 0 && i < site.ledges && !s.only && s.yaw === 0)
    .map((s) => [s.c[0] - s.h[0], s.c[1] - s.h[1], s.c[2] - s.h[2], s.c[0] + s.h[0], s.c[1] + s.h[1], s.c[2] + s.h[2]]),
}
writeFileSync(work + '/scene.bin', bake.bytes())
writeFileSync(work + '/scene.json', JSON.stringify(head))
const tris: Record<string, number> = {}
for (const m of meshes) tris[m.kind] = (tris[m.kind] ?? 0) + m.count / 3
console.log(
  JSON.stringify({
    stamp,
    density: scene.density,
    outdoor: +head.outdoor.toFixed(1),
    charts: slots.length,
    meshes: meshes.length,
    tris,
    props: site.props.length,
    propTris: site.props.reduce((n, p) => n + w.library.props[p.prop].tris, 0),
    lamps: site.lamps.length,
    problems: problems.length,
  }),
)
