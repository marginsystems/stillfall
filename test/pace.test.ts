import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPace } from '../src/game/pace.ts'

const run = (step: (dt: number) => boolean, dt: number, seconds: number): number => {
  let told = 0
  for (let t = 0; t < seconds; t += dt) if (step(dt)) told++
  return told
}

test('a slow computer is told once, and only when it stays slow', () => {
  const slow = createPace()
  assert.equal(run(slow, 1 / 20, 4), 0)
  assert.equal(run(slow, 1 / 20, 30), 1)
  assert.equal(run(slow, 1 / 20, 60), 0)
})

test('a smooth game with a few stutters is left alone', () => {
  const smooth = createPace()
  for (let i = 0; i < 20; i++) {
    assert.equal(run(smooth, 1 / 60, 3), 0)
    assert.equal(run(smooth, 0.1, 0.3), 0)
  }
  assert.equal(run(createPace(), 1 / 40, 60), 0)
})
