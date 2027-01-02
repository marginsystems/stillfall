import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DIALS, dialAt } from '../src/sim/dials.ts'
import { nextToOpen } from '../src/ui/armory/stock.ts'
import { welcome } from '../src/ui/muster.ts'
import { createChange } from '../src/view/arms/change.ts'

test('the watch wears the best dial of the rank', () => {
  const levels = DIALS.map((d) => d.level)
  assert.deepEqual(
    levels,
    [...levels].sort((a, b) => a - b),
  )
  assert.equal(dialAt(0), DIALS[0])
  for (const [i, d] of DIALS.entries()) {
    assert.equal(dialAt(d.level), d)
    if (i) assert.equal(dialAt(d.level - 1), DIALS[i - 1])
  }
  assert.equal(dialAt(900), DIALS.at(-1))
})

test('a new level says that the watch has a new dial', () => {
  assert.equal(welcome(5, 6), 'New in the armory: Escapement Brake. Your watch has a new dial: Silver Sunray.')
  assert.equal(welcome(11, 12), 'Your watch has a new dial: Salmon.')
  assert.equal(welcome(12, 13), 'New in the armory: Perlage finish.')
  assert.equal(nextToOpen(18, []), 'Level 19 opens the Black Lacquer dial for your watch')
  assert.equal(nextToOpen(28, []), 'Everything is open')
})

test('a change runs to its end before the next one starts', () => {
  const change = createChange(1)
  change.show(1, true)
  change.step(0.1)
  assert.deepEqual([change.was.value, change.now.value, change.turn.value], [1, 1, 1])
  change.show(2, false)
  change.step(0.1)
  assert.deepEqual([change.was.value, change.now.value, change.turn.value], [1, 2, 0])
  change.step(0.5)
  change.show(3, false)
  change.step(0.1)
  assert.equal(change.now.value, 2)
  assert.ok(change.turn.value > 0.7 && change.turn.value < 1, 'the running change hurries')
  change.step(0.1)
  assert.deepEqual([change.was.value, change.now.value, change.turn.value], [2, 3, 0])
})
