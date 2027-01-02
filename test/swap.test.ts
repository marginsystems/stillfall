import assert from 'node:assert/strict'
import test from 'node:test'
import { createSwap } from '../src/game/swap.ts'

const STEP = 1 / 60 / 0.35

test('a gun leaves before the gadget rises from below', () => {
  const swap = createSwap()
  swap.step(null, 1, false)
  let leaves = 0
  let last = 0
  let first = -1
  for (let draw = STEP; draw < 1 + STEP; draw += STEP) {
    const at = Math.min(draw, 1)
    const { gun, gadget } = swap.step('tools', at, false)
    assert.notEqual(gun.hidden, gadget.hidden, 'one rig at a time')
    if (!gun.hidden) {
      assert.ok(gun.leave !== undefined && gun.leave > last && gun.leave < 1)
      last = gun.leave
      leaves++
    } else {
      assert.equal(gadget.weapon, 'tools')
      assert.equal(gadget.leave, undefined)
      if (first < 0) first = gadget.draw
      if (at === 1) assert.equal(gadget.draw, 1)
    }
  }
  assert.ok(leaves >= 5, `${leaves} frames to put the gun away`)
  assert.ok(first >= 0 && first < 0.1, `the gadget starts at ${first}`)
})

test('a gadget leaves before the gun rises from below', () => {
  const swap = createSwap()
  swap.step('saw', 1, false)
  swap.step('saw', 1, false)
  const start = swap.step(null, STEP, false)
  assert.equal(start.gun.hidden, true)
  assert.equal(start.gadget.hidden, false)
  assert.equal(start.gadget.weapon, 'saw')
  assert.ok(start.gadget.leave! > 0 && start.gadget.leave! < 1)
  const after = swap.step(null, 0.35, false)
  assert.equal(after.gun.hidden, false)
  assert.equal(after.gadget.hidden, true)
  assert.equal(after.gadget.weapon, null)
  assert.ok(after.gun.draw < 0.05)
  assert.equal(swap.step(null, 1, false).gun.draw, 1)
})

test('a change inside one rig and a hidden rig pass through untouched', () => {
  const swap = createSwap()
  assert.deepEqual(swap.step(null, 0.2, false).gun, { hidden: false, draw: 0.2, leave: undefined })
  swap.step('saw', 1, false)
  swap.step('saw', 1, false)
  const tools = swap.step('tools', 0.1, false).gadget
  assert.deepEqual(tools, { weapon: 'tools', hidden: false, draw: 0.1, leave: undefined, quick: false })
  const dark = swap.step(null, 0.1, true)
  assert.equal(dark.gun.hidden, true)
  assert.equal(dark.gadget.hidden, true)
  assert.deepEqual(swap.step(null, 0.2, false).gun, { hidden: false, draw: 0.2, leave: undefined })
})

test('changing back while the gun still leaves brings the gun back', () => {
  const swap = createSwap()
  swap.step(null, 1, false)
  assert.equal(swap.step('saw', STEP, false).gun.hidden, false)
  const back = swap.step(null, STEP, false)
  assert.equal(back.gun.hidden, false)
  assert.equal(back.gun.leave, undefined)
  assert.equal(back.gadget.hidden, true)
})
