import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion, Vector3 } from 'three'
import type { Level } from '../src/sim/level.ts'
import { Bodies } from '../src/view/fx/bodies.ts'
import { buildCover, coverAt, Ground } from '../src/view/fx/cover.ts'
import { fracture } from '../src/view/fx/fracture.ts'
import { Dice } from '../src/view/fx/util.ts'

const level: Level = {
  half: 30,
  sun: [1, 0.5, 0],
  solids: [
    { c: [0, 3, 0], h: [3, 0.2, 3], yaw: 0, surface: 'concrete' },
    { c: [12, 1, 0], h: [4, 1, 0.5], yaw: Math.PI / 2, surface: 'brick' },
    { c: [-15, 5, 0], h: [2, 5, 2], yaw: 0, surface: 'concrete', only: 'move' },
  ],
  panes: [],
  hazards: [],
  rooms: [{ name: 'hut', min: [-4, 0, 10], max: [4, 4, 16] }],
  spawns: [],
  spots: [],
  puddles: [{ x: 0, z: -10, rx: 2, rz: 2 }],
  lamps: [],
  opening: { at: [0, 0, 0], yaw: 0, team: 0 },
  boss: { at: [0, 0, 0], yaw: 0, team: 1 },
}

test('the cover map stops rain on roofs and rooms and ignores invisible walls', () => {
  const c = buildCover(level, [0.894, 0.447, 0], 256)
  assert.ok(Math.abs(coverAt(c, c.top, 0, 0) - 3.2) < 1e-4)
  assert.equal(coverAt(c, c.top, 0, 13), 4)
  assert.equal(coverAt(c, c.top, -15, 0), 0)
  assert.equal(coverAt(c, c.top, 12, 3), 2)
  assert.equal(coverAt(c, c.top, 14, 0), 0)
  assert.ok(coverAt(c, c.wet, 0, -10) > 0.9)
  assert.ok(coverAt(c, c.shade, -5, 0) > 1.5)
  assert.equal(coverAt(c, c.shade, 5, 0), 0)
})

test('floors, sun rays and drips follow the solids', () => {
  const g = new Ground(level)
  assert.equal(g.floor(0, 1.5, 0), 0)
  assert.ok(Math.abs(g.floor(0, 4, 0) - 3.2) < 1e-6)
  assert.equal(g.floor(12, 2.5, 3), 2)
  assert.ok(g.cast(-1, 1, 0, 0.6, 0.8, 0, 50) < 5)
  assert.equal(g.cast(6, 1, 0, 0.6, 0.8, 0, 50), Infinity)
  const drips = g.drips(100)
  assert.ok(drips.length > 10)
  for (const d of drips) assert.ok(Math.max(Math.abs(d.x), Math.abs(d.z)) > 3)
})

test('a pane breaks into shards that fill it, small near the hit', () => {
  const shards = fracture(1.6, 1.4, 0.2, -0.1, new Dice(3))
  const area = shards.reduce((s, q) => s + q.area, 0)
  assert.ok(Math.abs(area - 1.6 * 1.4) < 0.01)
  assert.ok(shards.length > 100 && shards.length < 700)
  const mean = (list: typeof shards): number => list.reduce((s, q) => s + q.area, 0) / list.length
  assert.ok(mean(shards.filter((s) => s.dist < 0.15)) * 5 < mean(shards.filter((s) => s.dist > 0.6)))
  for (const s of shards) assert.ok(Math.abs(s.x + s.ax) <= 0.8001 && Math.abs(s.y + s.ay) <= 0.7001)
  assert.ok(fracture(8, 5, 0, 0, new Dice(4)).length < 1200)
})

test('a casing bounces and comes to rest on its side', () => {
  const b = new Bodies(4, { bounce: 0.38, grip: 0.65, drag: 0.3, rest: 0.35, flat: 'z' })
  const i = b.add(0, 1.4, 0, 1.5, 1, 0, 0.5, 0.006, 20, 25, new Dice(1))
  let bounced = false
  let falling = false
  for (let n = 0; n < 600; n++) {
    b.step(1 / 120)
    if (b.vel[1] < 0) falling = true
    else if (falling && b.vel[1] > 0) bounced = true
  }
  assert.ok(bounced)
  assert.equal(b.state[i], 2)
  assert.ok(Math.abs(b.pos[1] - 0.506) < 1e-4)
  const axis = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(b.rot, 0))
  assert.ok(Math.abs(axis.y) < 1e-3)
})

test('decals only stick to solids and the ground', () => {
  const g = new Ground(level)
  assert.ok(Math.abs(g.room(12.5, 1.5, 1, 1, 0, 0) - 0.5) < 1e-6)
  assert.equal(g.room(20, 1.5, 1, 1, 0, 0), -1)
  assert.equal(g.room(20, 0, 1, 0, 1, 0), Infinity)
  assert.equal(g.room(-13, 1, 0, 1, 0, 0), -1)
})
