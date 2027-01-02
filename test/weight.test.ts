import assert from 'node:assert/strict'
import test from 'node:test'
import { byFolder, groupsOf } from '../tools/weight.ts'

test('a start is told apart by what the button waits for, what comes beside it and what comes after', () => {
  const asked = [
    { file: 'world/scene.bin', at: 10 },
    { file: 'arms/pistol.glb', at: 20 },
    { file: 'arms/carbine.glb', at: 120 },
    { file: 'ui/cast/a.webp', at: 130 },
    { file: 'world/scene.bin', at: 500 },
    { file: 'full/1.webp', at: 510 },
  ]
  const groups = groupsOf({ asked, rest: 100, button: 500 }, new Set())
  assert.deepEqual(groups, {
    before: ['index.html', 'world/scene.bin', 'ui/cast/a.webp'],
    beside: ['arms/carbine.glb'],
    after: ['full/1.webp'],
    wrong: ['arms/pistol.glb'],
  })
})

test('the folders are added up, the heaviest first, and the page counts as one', () => {
  const sizes = new Map([
    ['index.html', 1],
    ['assets/index-1.js', 2],
    ['world/a.bin', 3],
    ['world/half/a.webp', 9],
    ['world/b.bin', 4],
  ])
  assert.deepEqual(
    [...byFolder(sizes)],
    [
      ['world/half', { files: 1, bytes: 9 }],
      ['world', { files: 2, bytes: 7 }],
      ['page', { files: 2, bytes: 3 }],
    ],
  )
})
