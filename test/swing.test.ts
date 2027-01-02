import assert from 'node:assert/strict'
import test from 'node:test'
import { byHand } from '../src/game/swing.ts'
import { createInput } from '../src/input.ts'

test('a fast turn with an exact mouse counts in full', () => {
  assert.ok(byHand(1800, -900, 16, true))
  const k = createInput()
  k.look(1800, 0, 1)
  assert.ok(Math.abs(k.yaw + 1800 * 0.0022) < 1e-9)
})

test('a jump of the pointer is ignored, a fast turn across a long frame is not', () => {
  assert.equal(byHand(960, 0, 16, false), false)
  assert.equal(byHand(0, -960, 4, false), false)
  assert.ok(byHand(960, 0, 50, false))
  assert.ok(byHand(-480, 200, 2, false))
  assert.equal(byHand(20000, 0, 16, true), false)
})
