import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createArena, enter, obey } from '../src/sim/arena.ts'
import { walk } from '../src/sim/body.ts'
import { blocked, ceilingAt, floorAt, RADIUS } from '../src/sim/collide.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor } from '../src/sim/types.ts'
import { STEP } from '../src/sim/world.ts'
import { loadGround } from '../tools/net-rig.ts'

const ground = loadGround()
const { field } = ground
const arena = createArena(ground, 1)
const a = enter(arena, 'Ana', 1)
const ROWS = Array.from({ length: 84 }, (_, i) => i * 1.2 - 50)

interface Place {
  at: Vec3
  room: number
}

function places(from: number, to: number, height: number): Place[] {
  return [0.5, 1.5, 2.5, 3.6, 4.6].flatMap((top) =>
    ROWS.flatMap((x) =>
      ROWS.flatMap((z) => {
        const y = floorAt(field, x, z, top)
        const room = ceilingAt(field, x, y, z) - y
        return room < from || room > to || blocked(field, x, y, z, RADIUS, height) ? [] : [{ at: [x, y, z], room }]
      }),
    ),
  )
}

const put = (at: Vec3, rest: Partial<Actor>): unknown =>
  Object.assign(a, { pos: [...at], vel: [0, 0, 0], grounded: true, crouch: 0, alive: true, ...rest })

function farthest(steps: number, step: () => void): number {
  let most = 0
  for (let i = 0; i < steps; i++) {
    const [x, , z] = a.pos
    step()
    most = Math.max(most, Math.hypot(a.pos[0] - x, a.pos[2] - z))
  }
  return most
}

test('a jump under a ceiling moves nobody aside', () => {
  const under = places(1.9, 3.2, 1.8)
  assert.ok(under.length > 200, `${under.length} places`)
  for (const { at } of under) {
    put(at, { vel: [0, 5.6, 0], grounded: false })
    const most = farthest(40, () => walk(arena, a, 0, 0, 11, STEP))
    assert.ok(most < 0.5, `thrown ${most.toFixed(2)} m from ${at.map((v) => v.toFixed(1)).join(' ')}`)
  }
})

test('nobody steps onto something where there is no room for them', () => {
  const ways = [0, 1, 2, 3].map((i): [number, number] => [Math.round(Math.cos((i * Math.PI) / 2)), (i % 2) * (2 - i)])
  let tries = 0
  for (const { at } of places(1.26, 1.69, 1.25))
    for (const [x, z] of ways)
      for (const far of [0.5, 1, 1.5]) {
        const from: Vec3 = [at[0] + x * far, at[1] - 0.2, at[2] + z * far]
        const open = !blocked(field, ...from, RADIUS, 1.8) && floorAt(field, from[0], from[2], from[1]) < from[1]
        if (!open) continue
        tries++
        put(from, { vel: [-x * 5, 0, -z * 5], grounded: false })
        const most = farthest(20, () => walk(arena, a, -x * 5, -z * 5, 11, STEP))
        assert.ok(most < 0.5, `thrown ${most.toFixed(2)} m from ${from.map((v) => v.toFixed(1)).join(' ')}`)
      }
  assert.ok(tries > 5, `${tries} tries`)
})

test('whoever crouches under something low stays down until there is room', () => {
  const low = places(1.3, 1.72, 1.25)
  assert.ok(low.length > 5, `${low.length} places`)
  for (const { at, room } of low) {
    put(at, { crouch: 1 })
    const most = farthest(40, () => obey(arena, a, idle()))
    assert.ok(most < 0.5, `thrown ${most.toFixed(2)} m from ${at.map((v) => v.toFixed(1)).join(' ')}, room ${room}`)
  }
  put(places(2.5, 3.2, 1.8)[0].at, { crouch: 1 })
  farthest(40, () => obey(arena, a, idle()))
  assert.equal(a.crouch, 0)
})
