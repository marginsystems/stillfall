import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { buildProblems, packedSize } from '../tools/check-build.ts'

const MB = 1024 * 1024

test('a build inside the budget passes', () => {
  assert.deepEqual(buildProblems(new Map([['a.js', MB]]), 1), [])
})

test('a build over the budget names its largest file first', () => {
  const problems = buildProblems(
    new Map([
      ['small.js', MB / 2],
      ['song.mp3', MB * 3],
    ]),
    2,
  )
  assert.match(problems[0], /3\.50 MB, which must not exceed 2 MB/)
  assert.match(problems[2], /song\.mp3/)
})

test('a file counts with its packed size, or its own size when packing does not help', () => {
  assert.ok(packedSize(new Uint8Array(4096)) < 100)
  assert.equal(packedSize(randomBytes(4096)), 4096)
  assert.equal(packedSize(new Uint8Array(0)), 0)
})

test('a missing build fails', () => {
  assert.equal(buildProblems(new Map(), 2).length, 1)
})
