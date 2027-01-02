import assert from 'node:assert/strict'
import test from 'node:test'
import { touchOnly } from '../src/ui/standby.ts'

const device =
  (...answers: string[]) =>
  (query: string): boolean =>
    answers.includes(query)

const COARSE = '(pointer: coarse)'
const ANY_FINE = '(any-pointer: fine)'

test('a phone gets the light start', () => {
  assert.equal(touchOnly(device(COARSE), ''), true)
})

test('a computer, a touch laptop and a tablet with a trackpad load the game', () => {
  assert.equal(touchOnly(device(ANY_FINE), ''), false)
  assert.equal(touchOnly(device(COARSE, ANY_FINE), ''), false)
  assert.equal(touchOnly(device(), ''), false)
})

test('the button on the light start leads to the full game', () => {
  assert.equal(touchOnly(device(COARSE), '#full'), false)
})
