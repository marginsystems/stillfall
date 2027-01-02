import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { eyeOf, partAt, walk } from '../src/sim/body.ts'
import { blocked, cast, clear, floorAt } from '../src/sim/collide.ts'
import { parseLevel } from '../src/sim/parse.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { locate } from '../src/sim/nav.ts'
import { idle } from '../src/sim/player.ts'
import type { World } from '../src/sim/types.ts'
import { createWorld, deploy, prepare, step } from '../src/sim/world.ts'

const level = parseLevel(JSON.parse(readFileSync('public/world/level.json', 'utf8')))
const ground = prepare(level)

interface Leg {
  to: [x: number, z: number]
  hop?: boolean
  y: number
}

const WAY: Leg[] = [
  { to: [-14.5, -6.8], y: 3.6 },
  { to: [-14.6, -5.95], hop: true, y: 4.53 },
  { to: [-14.3, -5.35], hop: true, y: 5.74 },
  { to: [-13.15, -6], hop: true, y: 7.05 },
  { to: [-13.2, -4.7], y: 7.1 },
  { to: [-14.3, -3.2], y: 7.32 },
  { to: [-14.3, -2], y: 7.32 },
  { to: [-16.2, -2], hop: true, y: 7.2 },
  { to: [-16.95, -9], y: 7.2 },
  { to: [-18, -9], hop: true, y: 8.2 },
  { to: [-18.35, -9], y: 8.2 },
  { to: [-20, -9.2], hop: true, y: 9 },
  { to: [-22.15, -9.3], y: 9.3 },
  { to: [-24, -9.6], hop: true, y: 10.45 },
]

function alone(at: Vec3): World {
  const w = createWorld(ground, 1, { allies: 0, foes: 0 })
  deploy(w)
  w.player.pos = [...at]
  w.player.vel = [0, 0, 0]
  return w
}

function travel(w: World, leg: Leg): void {
  const p = w.player
  for (let i = 0; i < 300; i++) {
    const dx = leg.to[0] - p.pos[0]
    const dz = leg.to[1] - p.pos[2]
    const d = Math.hypot(dx, dz)
    const there = d < 0.12
    if (there && p.grounded && i > 5) break
    step(w, { ...idle(Math.atan2(-dx, -dz)), forward: there ? 0 : Math.min(1, d * 2), jump: leg.hop === true && i < 2 })
  }
  for (let i = 0; i < 20; i++) step(w, idle())
}

test('ordinary keys climb from the balcony to the top of the stair tower', () => {
  const w = alone([-13.6, 3.6, -8])
  for (const leg of WAY) {
    travel(w, leg)
    const at = w.player.pos
    assert.ok(Math.abs(at[1] - leg.y) < 0.12, `${leg.to.join(',')} should be ${leg.y} high, got ${at.join(',')}`)
  }
})

test('the top of the stair tower is open to the town', () => {
  const w = alone([-26, 10.45, -9])
  const p = w.player
  const sides = new Set<number>()
  for (const [x, z] of [
    [-27.5, -11.5],
    [-27.5, -6.5],
    [-24.5, -11.5],
    [-24.5, -6.5],
  ]) {
    p.pos = [x, 10.45, z]
    const open = new Set<number>()
    for (const s of ground.level.spots) {
      if (s.at[1] > 0.1 || !clear(ground.field, [s.at[0], 1.64, s.at[2]], partAt(p, 'chest'))) continue
      open.add(Math.round((Math.atan2(s.at[0] - x, s.at[2] - z) / Math.PI) * 2 + 2) % 4)
    }
    assert.ok(open.size >= 3, `seen from ${open.size} sides at ${x},${z}`)
    for (const o of open) sides.add(o)
  }
  assert.equal(sides.size, 4)
  assert.equal(locate(ground.nav, [-26, 10.45, -9]), -1)
})

test('bots shoot at somebody on the stair tower and do not gather below', () => {
  const w = createWorld(ground, 5, { allies: 0, foes: 9 })
  deploy(w)
  let shots = 0
  let crowd = 0
  let samples = 0
  for (let i = 0; i < 60 * 40; i++) {
    const p = w.player
    p.pos = [-24, 10.45, -8]
    p.health = 100
    p.alive = true
    for (const e of step(w, idle())) if (e.type === 'shot' && e.id !== p.id) shots++
    if (i < 600 || i % 60) continue
    samples++
    crowd += w.actors.filter((a) => a !== p && a.alive && Math.hypot(a.pos[0] + 23, a.pos[2] + 9) < 9).length
  }
  assert.ok(shots > 20, `${shots} shots`)
  assert.ok(crowd / samples < 4, `${crowd / samples} bots below`)
})

test('a jump under a canopy ends at its underside and moves nobody aside', () => {
  let tried = 0
  for (const s of level.solids) {
    const under = s.c[1] - s.h[1]
    if (s.c[1] > 3.4 || under < 1.95 || under > 2.75 || Math.min(s.h[0], s.h[2]) < 0.28) continue
    const [x, , z] = s.c
    if (floorAt(ground.field, x, z, 0) > 0 || blocked(ground.field, x, 0, z, 0.36, 1.8)) continue
    tried++
    const w = alone([x, 0, z])
    step(w, { ...idle(), jump: true })
    let top = 0
    for (let i = 0; i < 70; i++) {
      step(w, idle())
      top = Math.max(top, w.player.pos[1])
    }
    assert.ok(Math.hypot(w.player.pos[0] - x, w.player.pos[2] - z) < 0.02, `pushed aside under ${s.c.join(',')}`)
    assert.ok(top + 1.8 < under + 0.01 && top > 0.05)
  }
  assert.ok(tried >= 8, `${tried} canopies tried`)
})

test('nobody is caught on a canopy or a roof', () => {
  const w = alone([0, 0, 0])
  const p = w.player
  let tried = 0
  for (const s of level.solids) {
    const top = s.c[1] + s.h[1]
    if (s.only === 'shoot' || top < 2.3 || top > 11 || s.h[0] * s.h[2] < 0.03) continue
    const [x, , z] = s.c
    if (Math.abs(floorAt(ground.field, x, z, top) - top) > 0.02 || blocked(ground.field, x, top, z, 0.35, 1.8)) continue
    if (Math.abs(x) > 69 || Math.abs(z) > 69) continue
    tried++
    let far = 0
    for (let k = 0; k < 6; k++) {
      p.pos = [x, top, z]
      p.vel = [0, 0, 0]
      p.grounded = true
      const a = (k * Math.PI) / 3
      for (let i = 0; i < 60; i++) {
        if (i === 15 && p.grounded) {
          p.vel[1] = 5.6
          p.grounded = false
        }
        walk(w, p, Math.cos(a) * 4.6, Math.sin(a) * 4.6, 11, 1 / 60)
        assert.ok(Math.abs(p.pos[0]) < 70 && Math.abs(p.pos[2]) < 70)
      }
      far = Math.max(far, Math.hypot(p.pos[0] - x, p.pos[2] - z))
      w.events.length = 0
    }
    assert.ok(far > 1, `caught at ${s.c.join(',')}`)
    assert.ok(eyeOf(p)[1] > 1)
  }
  assert.ok(tried > 180, `${tried} places tried`)
})

test('the piers of a building stop rounds and let people slide past', () => {
  let tried = 0
  for (const s of level.solids) {
    const thin = Math.min(s.h[0], s.h[2])
    if (s.only !== 'shoot' || s.yaw !== 0 || s.h[1] < 1.2 || thin > 0.13 || s.c[1] - s.h[1] > 0.1) continue
    const axis = s.h[0] < s.h[2] ? 0 : 2
    for (const side of [1, -1]) {
      const from: Vec3 = [s.c[0], 1.5, s.c[2]]
      from[axis] += side * (thin + 1)
      const dir: Vec3 = [0, 0, 0]
      dir[axis] = -side
      const hit = cast(ground.field, from, dir, 3)
      if (!hit || Math.abs(hit.t - 1) > 0.002) continue
      const beside: Vec3 = [s.c[0], 0, s.c[2]]
      beside[axis] += side * (0.37 - thin)
      if (blocked(ground.field, beside[0], 0, beside[2], 0.35, 1.8)) continue
      tried++
    }
  }
  assert.ok(tried >= 20, `${tried} piers tried`)
})
