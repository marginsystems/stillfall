import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultBinds } from '../src/binds.ts'
import { tipsFor } from '../src/ui/tips.ts'

test('the first tip while loading is the time bubble', () => {
  const [first] = tipsFor(defaultBinds())
  assert.equal(first.action, 'slow')
  assert.match(first.text, /^opens a time bubble/)
})

test('a tip for an action without a key is left out', () => {
  const binds = defaultBinds()
  const all = tipsFor(binds).length
  binds.slot4 = ['', '']
  const left = tipsFor(binds)
  assert.equal(left.length, all - 1)
  assert.ok(left.every((t) => t.action !== 'slot4'))
})
