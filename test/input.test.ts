import assert from 'node:assert/strict'
import test from 'node:test'
import { createInput } from '../src/input.ts'

test('opposite keys cancel and both layouts work', () => {
  const k = createInput()
  k.press('KeyD')
  k.press('ArrowUp')
  assert.deepEqual([k.read().right, k.read().forward], [1, 1])
  k.press('KeyA')
  assert.equal(k.read().right, 0)
})

test('a short tap survives until the next step and counts once', () => {
  const k = createInput()
  k.press('Mouse0')
  k.release('Mouse0')
  k.press('KeyQ')
  const c = k.read()
  assert.ok(c.fire && c.slow)
  const d = k.read()
  assert.ok(!d.fire && !d.slow)
})

test('losing focus lets go of every key', () => {
  const k = createInput()
  k.press('KeyW')
  k.clear()
  assert.equal(k.read().forward, 0)
  assert.equal(k.press('F5'), false)
})

test('aiming slows the look', () => {
  const k = createInput()
  k.look(100, 0, 2)
  assert.ok(Math.abs(k.yaw + 0.11) < 1e-9)
})
