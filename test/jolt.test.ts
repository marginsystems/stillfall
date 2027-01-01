import assert from 'node:assert/strict'
import test from 'node:test'
import { createJolt } from '../src/view/jolt.ts'

test('a hit from the right throws the view left and settles', () => {
  const j = createJolt()
  j.hit([-1, 0, 0], 0, 1)
  for (let i = 0; i < 4; i++) j.step(1 / 60)
  assert.ok(j.roll > 0.03, `roll ${j.roll}`)
  assert.ok(j.push[0] < -0.03, `push ${j.push[0]}`)
  for (let i = 0; i < 60; i++) j.step(1 / 60)
  assert.ok(Math.abs(j.roll) < 0.002)
})

test('a hit from the front tips the view up', () => {
  const j = createJolt()
  j.hit([0, 0, 1], 0, 1)
  for (let i = 0; i < 4; i++) j.step(1 / 60)
  assert.ok(j.pitch > 0.02, `pitch ${j.pitch}`)
  j.reset()
  assert.equal(j.pitch, 0)
})
