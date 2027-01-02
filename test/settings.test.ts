import assert from 'node:assert/strict'
import test from 'node:test'
import { readSettings } from '../src/game/settings.ts'

test('settings fall back and stay in range', () => {
  assert.equal(readSettings(null).sens, 1)
  assert.equal(readSettings('{oops').sound, true)
  const s = readSettings('{"sens":40,"scale":0.1,"cine":false}')
  assert.deepEqual([s.sens, s.scale, s.cine], [3, 0.5, false])
  assert.equal(s.aimSens, 1)
  const low = readSettings('{"sens":0.08,"aimSens":0.01}')
  assert.deepEqual([low.sens, low.aimSens], [0.08, 0.2])
})

test('bindings and aim mode are kept', () => {
  const s = readSettings('{"binds":{"aim":["KeyV",""]},"aim":"hold","wheel":false}')
  assert.deepEqual([s.binds.aim[0], s.aim, s.wheel], ['KeyV', 'hold', false])
  assert.equal(readSettings('{"aim":"nope"}').aim, 'keys')
})

test('the chosen character and the ones already looked at are kept', () => {
  const s = readSettings('{"look":"diver","seen":["aviator","diver","king",7]}')
  assert.deepEqual([s.look, s.seen], ['diver', ['aviator', 'diver']])
  for (const text of [null, '{}', '{"look":"king","seen":"all"}']) {
    const fresh = readSettings(text)
    assert.deepEqual([fresh.look, fresh.seen], ['surveyor', []])
  }
})
