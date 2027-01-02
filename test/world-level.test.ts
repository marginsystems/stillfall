import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import { Color } from 'three'
import type { Level } from '../src/sim/level.ts'
import type { LightInfo, SceneInfo } from '../src/view/world/format.ts'
import { createProbes } from '../src/view/world/probes.ts'
import { levelProblems, sightline, worldProblems } from '../tools/world/checks.ts'
import { LANE } from '../tools/world/grounds.ts'
import { compose } from '../tools/world/level.ts'
import { navigate } from '../tools/world/nav.ts'

const read = <T>(name: string): T => JSON.parse(readFileSync(`public/world/${name}`, 'utf8')) as T
const level = read<Level>('level.json')

test('the level has what the game asks for', () => {
  assert.equal(level.half, 70)
  const count = (kind: string): number => level.spots.filter((s) => s.kind === kind).length
  assert.ok(count('cover') >= 40)
  assert.ok(count('perch') >= 8)
  assert.ok(count('roam') >= 30)
  assert.ok(level.panes.length >= 20 && level.panes.length <= 40)
  assert.ok(level.hazards.length >= 8 && level.hazards.length <= 12)
  assert.ok(level.puddles.length > 0 && level.lamps.length > 0)
  for (const team of [0, 1]) {
    const own = level.spawns.filter((s) => s.team === team)
    assert.ok(own.length >= 8)
    for (const s of own) assert.ok(team === 0 ? s.at[2] > 0 : s.at[2] < 0)
  }
  const [x, y, z] = level.sun
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-3)
  const elevation = (Math.asin(y) * 180) / Math.PI
  assert.ok(elevation >= 12 && elevation <= 25)
  assert.ok(z < 0)
})

test('every spawn and spot is clear and reachable, and the teams cannot see each other', () => {
  assert.deepEqual(levelProblems(level, navigate(level, level.opening.at)), [])
})

test('the main street has a long sightline', () => {
  assert.ok(sightline(level, LANE) >= 80)
})

test('raised perches can be walked to', () => {
  assert.ok(level.spots.filter((s) => s.kind === 'perch' && s.at[1] > 3).length >= 6)
})

test('the generated town passes its placement checks and matches the shipped level', () => {
  const w = compose()
  assert.deepEqual(worldProblems(w), [])
  assert.ok(w.site.buildings.length >= 7 && w.site.buildings.length <= 9)
  assert.ok(w.site.buildings.filter((b) => b.upper).length >= 2)
  assert.equal(w.level.solids.length, level.solids.length)
  assert.deepEqual(w.level.panes, level.panes)
})

test('the baked light belongs to the shipped scene and files fit the budget', () => {
  assert.equal(read<LightInfo>('light.json').stamp, read<SceneInfo>('scene.json').stamp)
  let total = 0
  for (const f of readdirSync('public/world', { recursive: true, encoding: 'utf8' })) {
    const s = statSync(join('public/world', f))
    if (!s.isFile()) continue
    assert.ok(s.size < 45e6, f)
    total += s.size
  }
  assert.ok(total < 120e6)
})

const buffer = (name: string): ArrayBuffer => {
  const b = inflateSync(readFileSync(`public/world/${name}`))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}

test('every room has valid directional probes, lamps and lightmap coverage', () => {
  const light = read<LightInfo>('light.json')
  const scene = read<SceneInfo>('scene.json')
  assert.equal(light.rooms.length, level.rooms.length)
  assert.ok(scene.density >= 32 && scene.atlas >= 4096)
  assert.ok(light.stats.indoorSpacing <= 1.2)
  const probes = createProbes(light, buffer('probes.bin'), scene.zones)
  const geo = buffer('scene.bin')
  const area = new Float64Array(level.rooms.length)
  for (const m of scene.meshes) {
    if (m.kind !== 'map') continue
    const pos = new Float32Array(geo, m.pos, m.vertices * 3)
    const info = new Uint8Array(geo, m.info, m.vertices * 4)
    const lm = new Uint16Array(geo, m.lm, m.vertices * 2)
    const idx = m.vertices < 65536 ? new Uint16Array(geo, m.idx, m.count) : new Uint32Array(geo, m.idx, m.count)
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]
      const room = info[a * 4 + 1] - 1
      if (room < 0) continue
      const u = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k])
      const v = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k])
      const size = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
      const texels =
        (Math.abs(
          (lm[b * 2] - lm[a * 2]) * (lm[c * 2 + 1] - lm[a * 2 + 1]) -
            (lm[c * 2] - lm[a * 2]) * (lm[b * 2 + 1] - lm[a * 2 + 1]),
        ) /
          2 /
          65535 ** 2) *
        scene.atlas ** 2
      if (size > 1) assert.ok(Math.sqrt(texels / size) > 14, `${level.rooms[room].name} has a sparse lightmap face`)
      area[room] += size
    }
  }
  const c = new Color()
  level.rooms.forEach((r, i) => {
    const l = light.rooms[i]
    const [w, h, d] = [0, 1, 2].map((k) => r.max[k] - r.min[k])
    assert.equal(l.name, r.name)
    assert.ok(l.building.length > 0, r.name)
    assert.ok(area[i] > 2 * w * d + (w + d) * h, `${r.name} lacks lightmapped surfaces`)
    assert.ok(l.texels > area[i] * 100 && l.coverage > 0.5, `${r.name} lacks lightmap coverage`)
    assert.ok(l.lamps >= 1, `${r.name} has no lamp`)
    assert.ok(l.median > 0.05 && l.median < 0.3, `${r.name} median ${l.median}`)
    assert.ok(l.p90 > l.p10 * 2.5, `${r.name} is flatly lit`)
    assert.ok(l.probes >= 8, `${r.name} has ${l.probes} probes`)
    for (const k of [0, 1, 2]) {
      assert.ok(l.spacing[k] <= light.stats.indoorSpacing * 1.5, `${r.name} probes are sparse`)
      assert.ok(l.origin[k] > r.min[k] && l.origin[k] + l.spacing[k] * (l.counts[k] - 1) < r.max[k], r.name)
    }
    for (const [fx, fz] of [
      [0.2, 0.2],
      [0.5, 0.5],
      [0.8, 0.7],
    ]) {
      const at: [number, number, number] = [r.min[0] + w * fx, r.min[1] + 1.5, r.min[2] + d * fz]
      assert.equal(probes.zoneAt(...at), i)
      probes.average(...at, c)
      const v = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
      assert.ok(Number.isFinite(v) && v > 0.01 && v < 1.5, `${r.name} probe reads ${v}`)
    }
  })
  assert.ok(light.stats.indoorContrast > 2.5)
})

test('the three corners of a triangle of the town agree on everything that is not blended between them', () => {
  const info = read<SceneInfo>('scene.json')
  const packed = inflateSync(readFileSync('public/world/scene.bin'))
  const data = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength)
  for (const m of info.meshes) {
    const flat = new Uint8Array(data, m.info, m.vertices * 4)
    const index = m.vertices < 65536 ? new Uint16Array(data, m.idx, m.count) : new Uint32Array(data, m.idx, m.count)
    for (let t = 0; t < index.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b, c] = [0, 1, 2].map((v) => flat[index[t + v] * 4 + k])
        if (a !== b || b !== c) assert.fail(`${m.kind} ${m.group}, triangle ${t / 3}`)
      }
  }
})
