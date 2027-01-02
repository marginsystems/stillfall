import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WEAPONS } from '../src/sim/weapons.ts'
import { createRaised, scopeMask, scopeNear, scopeOpen, scopeTaken, scopeZoom } from '../src/view/scope.ts'

const { aimTime, zoom } = WEAPONS.sniper
const FRAME = 1 / 60 / aimTime
const aims = Array.from({ length: 1001 }, (_, i) => i / 1000)

test('the street grows into the scope without a step', () => {
  for (const aim of aims) {
    const grown = scopeZoom(Math.min(1, aim + FRAME), zoom) / scopeZoom(aim, zoom)
    assert.ok(grown >= 1 && grown < 1.55, `${grown.toFixed(2)} times larger in the frame after ${aim}`)
  }
  assert.equal(scopeZoom(0, zoom), 1)
  assert.ok(Math.abs(scopeZoom(1, zoom) - zoom) < 1e-9)
})

test('the rifle leaves only when mask and eyepiece are fully in place', () => {
  for (const aim of aims) {
    if (!scopeTaken(aim)) continue
    assert.equal(scopeMask(aim), 1)
    assert.equal(scopeNear(aim), 1)
    assert.equal(scopeOpen(aim), 1)
  }
  assert.equal(scopeTaken(1), true)
  for (const share of [scopeMask, scopeNear, scopeOpen]) assert.equal(share(0), 0)
})

test('the eye reaches the scope over several frames', () => {
  for (const share of [scopeMask, scopeNear, scopeOpen])
    for (const aim of aims) assert.ok(share(Math.min(1, aim + FRAME)) - share(aim) < 0.4)
})

test('the aim belongs to the weapon it was raised with until it is down', () => {
  const raised = createRaised()
  assert.equal(raised('sniper', 0), 'sniper')
  assert.equal(raised('sniper', 1), 'sniper')
  assert.equal(raised('carbine', 0.9), 'sniper')
  assert.equal(raised('carbine', 0.9), 'sniper')
  assert.equal(raised('carbine', 0.1), 'sniper')
  assert.equal(raised('carbine', 0), 'carbine')
  assert.equal(raised('carbine', 1), 'carbine')
  assert.equal(raised('sniper', 0.9), 'carbine')
  assert.equal(raised('sniper', 0.2), 'carbine')
  assert.equal(raised('sniper', 0.26), 'sniper')
})
