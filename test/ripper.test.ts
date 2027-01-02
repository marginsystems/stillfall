import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Ear } from '../src/audio/contract.ts'
import { ring, toneOf } from '../src/audio/whine.ts'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { LIVE_SAW, stepThrown, toss } from '../src/sim/gadgets.ts'
import type { Actor, World } from '../src/sim/types.ts'
import { add, len, norm, sub } from '../src/sim/vec.ts'
import { WEAPONS } from '../src/sim/weapons.ts'
import { createWorld, STEP } from '../src/sim/world.ts'
import { looming, warning } from '../src/view/gadgets/flight.ts'
import { escapes, REACTION } from '../tools/balance/dodge.ts'
import { field, RULES, stand } from '../tools/balance/stage.ts'

const LINE = 0.15

function pair(free: boolean, human: boolean): { w: World; by: Actor; target: Actor } {
  const w = createWorld(field(), 1, { ...RULES, free })
  w.actors = []
  const [by, target] = [12, -12].map((z) => stand(w, { arm: { id: 'saw' }, gait: 'stand', skill: 'sharp' }, 1, z).a)
  target.human = human
  return { w, by, target }
}

function struck(free: boolean, human: boolean, beside: number, bounces = 0): boolean {
  const { w, by, target } = pair(free, human)
  const aim = add(partAt(target, 'chest'), [1, 0, 0], beside)
  const t = toss(w, by, 'saw', norm(sub(aim, eyeOf(by))), 0)
  t.bounces = bounces
  for (let i = 0; i < 90 && !t.struck.length; i++) stepThrown(w, STEP)
  return t.struck.length > 0
}

test('somebody who sees the blade at 25 m gets away, at 8 m nobody does', () => {
  assert.ok(escapes(25, REACTION + LINE))
  assert.ok(escapes(40, REACTION + LINE))
  assert.ok(!escapes(8, REACTION))
  assert.ok(!escapes(25, 2))
})

test('the blade does not bend towards people, but still towards bots', () => {
  assert.ok(struck(true, true, 0))
  assert.ok(!struck(true, true, 0.6))
  assert.ok(struck(true, false, 0.6))
  assert.ok(!struck(true, true, 1, 1))
  assert.ok(struck(true, false, 1, 1))
})

test('only the live match has the slow blade', () => {
  for (const [free, speed] of [
    [true, LIVE_SAW],
    [false, WEAPONS.saw.speed],
  ] as const) {
    const { w, by } = pair(free, true)
    assert.ok(Math.abs(len(toss(w, by, 'saw', [0, 0, -1], 0).vel) - speed) < 1e-6)
  }
})

test('a blade that comes closer whines louder and higher, from its side, and falls once it is past', () => {
  const ear: Ear = { pos: [0, 1.6, 0], yaw: 0, slow: 0, shelter: 0, health: 1 }
  const at = (x: number, z: number): ReturnType<typeof toneOf> =>
    toneOf(ear, { id: 1, pos: [x, 1.6, z], vel: [0, 0, 32] })
  const way = [-40, -25, -12, -3].map((z) => at(1, z))
  for (let i = 1; i < way.length; i++) {
    assert.ok(way[i].db > way[i - 1].db + 2)
    assert.ok(way[i].rate > way[i - 1].rate)
  }
  assert.ok(at(6, -6).pan > 0.3 && at(-6, -6).pan < -0.3)
  assert.ok(at(1, 12).db < at(1, -12).db - 5 && at(1, 12).rate < at(1, -12).rate)
  for (let z = -40; z < 20; z += 32 / 60) assert.ok(Math.abs(at(1, z).db - at(1, z + 32 / 60).db) < 3.5)
  const wave = ring(8000)
  assert.ok(Math.max(...wave) <= 1 && Math.abs(wave[0] - wave[7999]) < 0.5)
})

test('the blade grows in the picture all the way and its glow never jumps', () => {
  for (let m = 40; m > 1; m -= 0.5) assert.ok(looming(m - 0.5) / (m - 0.5) > looming(m) / m)
  assert.equal(looming(2), 1)
  assert.equal(warning(0, 0), 0)
  for (let t = 0; t < 0.3; t += STEP) {
    assert.ok(Math.abs(warning(t + STEP, 0) - warning(t, 0)) < 0.25)
    assert.ok(Math.abs(warning(1, t + STEP) - warning(1, t)) < 0.25)
  }
})
