import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LOADOUT } from '../src/sim/weapons.ts'
import { statsOf } from '../src/ui/armory/stats.ts'
import { createTurn, nearestTurn } from '../src/view/armory/turn.ts'
import type { Turn, View } from '../src/view/armory/turn.ts'

const WHOLE: View = { yaw: 1.84, pitch: 0.16, wide: 0.9, at: [0, 0, -0.2], roams: true }
const SCOPE: View = { yaw: 2.06, pitch: 0.24, wide: 0.42, at: [0, 0.08, -0.1], roams: false }
const STEP = 1 / 60

function run(turn: Turn, seconds: number): { farthest: number } {
  let farthest = 0
  for (let t = 0; t < seconds; t += STEP) {
    const was = turn.yaw
    turn.step(STEP)
    farthest = Math.max(farthest, Math.abs(turn.yaw - was))
  }
  return { farthest }
}

test('the weapon keeps turning after a throw and comes to rest', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  for (let i = 0; i < 12; i++) {
    turn.drag(0.05, 0, STEP)
    turn.step(STEP)
  }
  turn.drop()
  const thrown = turn.yaw
  run(turn, 0.2)
  assert.ok(turn.yaw > thrown + 0.2)
  run(turn, 3)
  const rest = turn.yaw
  run(turn, 1)
  assert.ok(Math.abs(turn.yaw - rest) < 0.01)
})

test('a hand that stops before it lets go throws nothing', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  turn.drag(0.3, 0, STEP)
  run(turn, 0.2)
  turn.drop()
  const at = turn.yaw
  run(turn, 1)
  assert.ok(Math.abs(turn.yaw - at) < 1e-6)
})

test('a mount is reached within a second and a half, by the short way, without a jump', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  for (let i = 0; i < 40; i++) turn.drag(0.2, 0, STEP)
  turn.drop()
  run(turn, 3)
  const from = turn.yaw
  turn.show(SCOPE)
  const { farthest } = run(turn, 1.5)
  assert.ok(Math.abs(turn.yaw - from) <= Math.PI + 0.05)
  assert.ok(Math.abs(turn.yaw - nearestTurn(from, SCOPE.yaw)) < 0.02)
  assert.ok(Math.abs(turn.wide - SCOPE.wide) < 0.01)
  assert.ok(farthest < 0.16)
})

test('it turns by itself only when nobody touches it, and not for people who asked for less motion', () => {
  const lively = createTurn(WHOLE, { still: false })
  const still = createTurn(WHOLE, { still: true })
  const first = run(lively, 3)
  assert.ok(first.farthest < 1e-3)
  const later = run(lively, 6)
  run(still, 9)
  assert.ok(lively.yaw - WHOLE.yaw > 0.3)
  assert.ok(later.farthest < 0.004)
  assert.ok(Math.abs(still.yaw - WHOLE.yaw) < 1e-3)
})

test('the wheel and the tilt stay within limits', () => {
  const turn = createTurn(WHOLE, { still: true })
  for (let i = 0; i < 90; i++) turn.zoom(-1)
  run(turn, 2)
  assert.ok(turn.close > 0.4 && turn.close < 0.5)
  for (let i = 0; i < 90; i++) turn.zoom(1)
  for (let i = 0; i < 30; i++) turn.nudge(0, 1)
  run(turn, 4)
  assert.ok(turn.close < 1.35)
  assert.ok(turn.pitch < 1.15)
})

test('every weapon has five numbers that fit on their bars', () => {
  for (const arm of LOADOUT) {
    const stats = statsOf(arm, {})
    assert.equal(stats.length, 5)
    for (const s of stats) assert.ok(s.share > 0 && s.share <= 1 && s.text !== '', `${arm} ${s.id}`)
  }
})

test('a brake shows less recoil and a long magazine more rounds', () => {
  const plain = statsOf('carbine', {})
  const full = statsOf('carbine', { muzzle: 'brake', magazine: 'mainspring' })
  assert.ok(full[2].value < plain[2].value)
  assert.equal(full[4].text, '45')
})
