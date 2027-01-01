import assert from 'node:assert/strict'
import test from 'node:test'
import { readSettings } from '../src/game/settings.ts'

test('settings fall back and stay in range', () => {
  assert.equal(readSettings(null).sens, 1)
  assert.equal(readSettings('{oops').sound, true)
  const s = readSettings('{"sens":40,"scale":0.1,"cine":false}')
  assert.deepEqual([s.sens, s.scale, s.cine], [3, 0.5, false])
})
