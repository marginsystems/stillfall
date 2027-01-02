import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { buildProblems, comesLater, packedSize, sentSize, startProblems } from '../tools/check-build.ts'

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

test('what a first visitor waits for has its own limit, and a file nobody listed counts', () => {
  const sizes = new Map([
    ['world/scene.bin', 2e6],
    ['world/new.webp', 1e6],
    ['arms/carbine.glb', 9e6],
    ['full/0123.webp', 9e6],
  ])
  assert.deepEqual(startProblems(sizes, 3), [])
  const problems = startProblems(sizes, 2.5)
  assert.match(problems[0], /waits for 3\.00 MB .* The limit is 2\.5 MB/)
  assert.match(problems[2], /world\/scene\.bin/)
  assert.equal(problems.length, 4)
})

test('models, pages and data are sent packed, pictures as they are', () => {
  const empty = new Uint8Array(4096)
  for (const file of ['a.glb', 'b.bin', 'c.js', 'd.json']) assert.ok(sentSize(file, empty) < 100)
  for (const file of ['a.webp', 'b.jpg', 'c.hdr']) assert.equal(sentSize(file, empty), 4096)
})

test('the start keeps what the title shows and the first weapon', () => {
  const start = ['arms/sniper.glb', 'arms/arms.glb', 'gadgets/knife.glb', 'soldiers/rifleman.glb', 'world/scene.bin']
  const later = ['arms/carbine.glb', 'gadgets/ripper.glb', 'soldiers/warden1.webp', 'full/1.webp', 'audio/rain.mp3']
  const none = new Set<string>()
  assert.deepEqual([start.some((f) => comesLater(f, none)), later.every((f) => comesLater(f, none))], [false, true])
})

test('a picture with a small copy comes later than the copy, and the heavier copy is for old browsers', () => {
  const all = new Set(['world/props/big0_d.jpg', 'world/props/half/big0_d.jpg', 'world/props/half/big0_d.avif'])
  const alone = ['world/props/new_d.jpg', 'world/props/half/new_d.jpg']
  assert.deepEqual(
    [...all, ...alone].filter((f) => !comesLater(f, all)),
    ['world/props/half/big0_d.avif', ...alone],
  )
})
