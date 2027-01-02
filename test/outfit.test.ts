import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  carry,
  choose,
  finishesNow,
  onOutfit,
  outfitNow,
  polish,
  readChoice,
  restore,
  rifleNow,
  welcome,
} from '../src/game/outfit.ts'

beforeEach(() => restore(''))

test('a broken or strange store gives a plain outfit', () => {
  for (const text of [null, '', '{', '[]', '7', 'null', '{"outfit":[]}', '{"outfit":{"carbine":"hush"},"rifle":9}'])
    assert.deepEqual(readChoice(text), { outfit: {}, finishes: {}, rifle: 'carbine', met: [] }, String(text))
})

test('parts that do not exist or do not fit are left out, and the rest stays', () => {
  const text = JSON.stringify({
    outfit: {
      carbine: { optic: 'meridian', muzzle: 'laser', grip: 'hush' },
      sniper: { optic: 'meridian' },
      bazooka: { optic: 'meridian' },
    },
  })
  assert.deepEqual(readChoice(text).outfit, { carbine: { optic: 'meridian' } })
})

test('a chosen part is kept, replaced and taken off again', () => {
  choose('carbine', 'optic', 'meridian')
  choose('carbine', 'muzzle', 'brake')
  choose('carbine', 'optic', 'openheart')
  assert.deepEqual(outfitNow(), { carbine: { optic: 'openheart', muzzle: 'brake' } })
  choose('carbine', 'optic', undefined)
  choose('carbine', 'muzzle', undefined)
  assert.deepEqual(outfitNow(), {})
})

test('a part never goes on a weapon it does not fit', () => {
  choose('pistol', 'optic', 'observatory')
  assert.deepEqual(outfitNow(), {})
})

test('listeners hear a change once, and nothing after they left', () => {
  let heard = 0
  const leave = onOutfit(() => heard++)
  choose('sniper', 'optic', 'observatory')
  choose('sniper', 'optic', 'observatory')
  assert.equal(heard, 1)
  leave()
  choose('sniper', 'optic', undefined)
  assert.equal(heard, 1)
})

test('the chosen rifle is kept, heard of, and read back', () => {
  let heard = 0
  const leave = onOutfit(() => heard++)
  carry('repeater')
  carry('repeater')
  assert.equal(heard, 1)
  assert.equal(rifleNow(), 'repeater')
  assert.equal(readChoice('{"rifle":"repeater"}').rifle, 'repeater')
  assert.equal(readChoice('{"rifle":"pistol"}').rifle, 'carbine')
  carry('carbine')
  leave()
  assert.equal(rifleNow(), 'carbine')
})

test('the first scope goes on by itself, once, and never over a choice', () => {
  assert.deepEqual(welcome(1), [])
  assert.deepEqual(welcome(2), ['Meridian 1x'])
  assert.deepEqual(outfitNow(), { carbine: { optic: 'meridian' }, repeater: { optic: 'meridian' } })
  choose('carbine', 'optic', undefined)
  restore(JSON.stringify(readChoice(JSON.stringify({ met: ['carbine', 'repeater', 'saw'] }))))
  assert.deepEqual(welcome(2), [])
  assert.deepEqual(welcome(20), ['Small Second 1x'])
  assert.deepEqual(outfitNow(), { pistol: { optic: 'second' } })
})

test('a finish is kept for each weapon, heard of once, and read back', () => {
  let heard = 0
  const leave = onOutfit(() => heard++)
  polish('carbine', 'sand')
  polish('carbine', 'sand')
  polish('pistol', 'rosegold')
  assert.equal(heard, 2)
  assert.deepEqual(finishesNow(), { carbine: 'sand', pistol: 'rosegold' })
  const text = JSON.stringify(readChoice(JSON.stringify({ finishes: finishesNow() })))
  polish('carbine', undefined)
  polish('pistol', undefined)
  leave()
  assert.deepEqual(finishesNow(), {})
  restore(text)
  assert.deepEqual(finishesNow(), { carbine: 'sand', pistol: 'rosegold' })
})

test('a finish that does not exist, or on a weapon that takes none, is left out', () => {
  const text = JSON.stringify({ finishes: { carbine: 'neon', saw: 'sand', bazooka: 'sand', sniper: 'geneva' } })
  assert.deepEqual(readChoice(text).finishes, { sniper: 'geneva' })
  assert.deepEqual(readChoice('{"finishes":["sand"]}').finishes, {})
})

test('a part that changes leaves the finish alone', () => {
  polish('carbine', 'perlage')
  choose('carbine', 'optic', 'meridian')
  assert.deepEqual(finishesNow(), { carbine: 'perlage' })
})
