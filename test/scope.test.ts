import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WEAPONS } from '../src/sim/weapons.ts'
import { scopeMask, scopeTaken, scopeZoom } from '../src/view/scope.ts'

const { aimTime, zoom } = WEAPONS.sniper
const FRAME = 1 / 60 / aimTime
const MASK_AT_THE_SIDES = 0.47
const aims = Array.from({ length: 1001 }, (_, i) => i / 1000)

test('the street grows into the scope without a step', () => {
  for (const aim of aims) {
    const grown = scopeZoom(Math.min(1, aim + FRAME), zoom) / scopeZoom(aim, zoom)
    assert.ok(grown >= 1 && grown < 1.55, `${grown.toFixed(2)} times larger in the frame after ${aim}`)
  }
  assert.equal(scopeZoom(0, zoom), 1)
  assert.ok(Math.abs(scopeZoom(1, zoom) - zoom) < 1e-9)
})

test('the mask has reached the sides of the picture when the rifle leaves', () => {
  for (const aim of aims) if (scopeTaken(aim)) assert.ok(scopeMask(aim) > MASK_AT_THE_SIDES, `open at ${aim}`)
  assert.equal(scopeTaken(0.79), false)
  assert.equal(scopeMask(0), 0)
  assert.equal(scopeMask(1), 1)
})
