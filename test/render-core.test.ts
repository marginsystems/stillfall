import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { trimCrown } from '../src/view/world/core.ts'

test('only the rings floating above the core are trimmed', () => {
  const g = new BufferGeometry()
  const tri = (x: number, y: number, z: number): number[] => [x, y, z, x + 5, y, z, x, y + 5, z]
  g.setAttribute(
    'position',
    new Float32BufferAttribute([...tri(50, 100, -1000), ...tri(100, 300, -1000), ...tri(600, 300, -1000)], 3),
  )
  g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8])
  trimCrown(g, [0, 0, -1000])
  assert.deepEqual(Array.from(g.index?.array ?? []), [0, 1, 2, 6, 7, 8])
})
