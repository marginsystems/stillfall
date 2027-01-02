import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { carry, choose, onOutfit, outfitNow, readChoice, restore, rifleNow, welcome } from '../src/game/outfit.ts'

beforeEach(() => restore(''))

test('a broken or strange store gives a plain outfit', () => {
  for (const text of [null, '', '{', '[]', '7', 'null', '{"outfit":[]}', '{"outfit":{"carbine":"hush"},"rifle":9}'])
    assert.deepEqual(readChoice(text), { outfit: {}, rifle: 'carbine', met: [] }, String(text))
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
