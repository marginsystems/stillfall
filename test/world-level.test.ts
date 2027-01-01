import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { Level } from '../src/sim/level.ts'
import type { LightInfo, SceneInfo } from '../src/view/world/format.ts'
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
