import assert from 'node:assert/strict'
import test from 'node:test'
import { trail } from '../src/sim/trails.ts'
import { yard } from '../src/sim/yard.ts'
import { grovePlan } from '../src/view/world/grove-plan.ts'

test('Blackbriar uses the trees from the bake and keeps plants off trails, paving, spawns and pools', async () => {
  const level = yard()
  level.oaks = [
    [-28, 0, -32],
    [-38, 0, -28],
    [-53, 0, 31],
  ]
  level.puddles.push({ x: -50, z: 5, rx: 4, rz: 3 })
  const mask = new Uint8Array(4 * 4 * 4)
  for (let i = 0; i < 16; i += 4) mask[(i + 3) * 4 + 1] = 255
  const { groups } = await grovePlan(level, mask.buffer)
  assert.deepEqual(
    groups.oak.map(({ x, z }) => [x, 0, z]),
    level.oaks,
  )
  const plants = [...groups.dogwood, ...groups['male-fern'], ...groups['meadow-grass'], ...groups.buttercup]
  assert.ok(plants.length > 1000)
  for (const { x, z } of plants) {
    assert.ok(trail(x, z) > 0)
    assert.ok(x < 40)
    for (const p of level.puddles) assert.ok(Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz) > 1)
    for (const { at } of level.spawns) assert.ok(Math.hypot(x - at[0], z - at[2]) > 1.5)
  }
})
