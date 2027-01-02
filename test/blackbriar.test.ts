import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import { Color } from 'three'
import { parseLevel } from '../src/sim/parse.ts'
import type { LightInfo, SceneInfo } from '../src/view/world/format.ts'
import { createProbes } from '../src/view/world/probes.ts'
import { worldProblems } from '../tools/world/checks.ts'
import { compose, readJson } from '../tools/world/level.ts'

const path = 'public/world/blackbriar/'
const level = parseLevel(readJson(path + 'level.json'))

test('the relay catwalk, both woodland routes and both safe starts connect to the shipped map', () => {
  const built = compose(true)
  assert.deepEqual(worldProblems(built), [])
  assert.deepEqual(JSON.parse(JSON.stringify(built.level)) as unknown, level)
  assert.ok(level.blackbriar)
  for (const side of [-1, 1]) {
    assert.ok(built.nav.reached([side * 49, 0, side * 16]))
    assert.ok(built.nav.reached([14.5, 3.6, side * 0.8]))
    assert.equal(level.spawns.filter((s) => s.at[2] * side > 0).length, 10)
  }
  assert.ok(level.oaks && level.oaks.length >= 130)
  for (const [x, , z] of level.oaks)
    if (Math.max(Math.abs(x), Math.abs(z)) < level.half)
      assert.ok(level.solids.some((s) => s.surface === 'wood' && s.c[0] === x && s.c[2] === z))
})

test('Blackbriar has its own Cycles atlas and six irradiance faces for each probe', () => {
  const light = readJson<LightInfo>(path + 'light.json')
  const scene = readJson<SceneInfo>(path + 'scene.json')
  assert.notEqual(scene.stamp, readJson<SceneInfo>('public/world/scene.json').stamp)
  assert.equal(light.stamp, scene.stamp)
  assert.ok(Math.abs(light.open - readJson<LightInfo>('public/world/light.json').open) < 0.04)
  assert.equal(light.rooms.length, level.rooms.length)
  assert.ok(scene.atlas >= 4096 && light.samples >= 48 && light.stats.probes > 60000)
  const data = inflateSync(readFileSync(path + 'probes.bin'))
  const probes = createProbes(light, Uint8Array.from(data).buffer, scene.zones)
  const c = new Color()
  for (const [x, y, z] of [...level.spawns, ...level.spots].map((s) => s.at)) {
    probes.average(x, y + 1.45, z, c)
    assert.ok(c.r + c.g + c.b > 0)
  }
  for (const room of light.rooms) assert.ok(room.probes > 0 && room.coverage > 0.75 && room.lamps > 0)
})
