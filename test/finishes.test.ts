import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CAST } from '../src/sim/cast.ts'
import { FINISHES, finishedAt, finishOf } from '../src/sim/finishes.ts'
import { FITTINGS, MOUNTS, RIFLES } from '../src/sim/fittings.ts'
import { nextToOpen, opened } from '../src/ui/armory/stock.ts'

test('every finish has a name of its own, a short line and a later level than the one before', () => {
  assert.equal(new Set(FINISHES.map((f) => f.id)).size, FINISHES.length)
  assert.equal(new Set(FINISHES.map((f) => f.name)).size, FINISHES.length)
  FINISHES.forEach((f, i) => {
    assert.ok(f.line.length <= 52, `${f.name} fits beside the weapon`)
    assert.ok(!/[–—]/.test(f.line))
    if (i) assert.ok(f.level > FINISHES[i - 1].level)
  })
})

test('a finish waits for its level, and an unknown one never counts', () => {
  const wanted = { carbine: 'stonewash', pistol: 'meteorite' } as const
  assert.deepEqual(finishedAt(wanted, 3), {})
  assert.deepEqual(finishedAt(wanted, 4), { carbine: 'stonewash' })
  assert.deepEqual(finishedAt(wanted, 28), wanted)
  assert.equal(finishOf('neon'), null)
  assert.equal(finishOf(undefined), null)
  assert.equal(finishOf('geneva'), 'geneva')
})

test('something opens at every one of the first eleven levels', () => {
  const levels = [...CAST, ...FINISHES, ...Object.values(FITTINGS)].map((x) => x.level).concat(Object.values(RIFLES))
  for (let level = 1; level <= 11; level++) assert.ok(levels.includes(level), `level ${level}`)
})

test('the armory says what came with a level and what comes next', () => {
  assert.deepEqual(opened(3, 4), ['C-16 Metronome', 'Stonewashed finish'])
  assert.deepEqual(opened(4, 4), [])
  assert.equal(nextToOpen(1, MOUNTS), 'Level 2 opens the Meridian 1x for the rifles')
  assert.equal(nextToOpen(1, []), 'Level 4 opens the C-16 Metronome')
  assert.equal(nextToOpen(6, MOUNTS), 'Level 7 opens the Regulator 2.5x for the rifles')
  assert.equal(nextToOpen(27, MOUNTS), 'Level 28 opens the Meteorite finish')
  assert.equal(nextToOpen(28, MOUNTS), 'Everything is open')
})
