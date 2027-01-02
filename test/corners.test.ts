import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import type { SceneInfo } from '../src/view/world/format.ts'

const SURFACES = ['map', 'probe', 'far']

function uneven(index: ArrayLike<number>, info: ArrayLike<number>): number {
  const told = (vertex: number): string => [info[vertex * 4], info[vertex * 4 + 1] > 0, info[vertex * 4 + 2]].join()
  let count = 0
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [told(index[i]), told(index[i + 1]), told(index[i + 2])]
    if (a !== b || b !== c) count++
  }
  return count
}

test('all corners of a triangle in the town carry the same flat values, so any of them may speak for it', () => {
  const { meshes } = JSON.parse(readFileSync('public/world/scene.json', 'utf8')) as SceneInfo
  const raw = new Uint8Array(inflateSync(readFileSync('public/world/scene.bin'))).buffer
  let triangles = 0
  for (const m of meshes) {
    if (!SURFACES.includes(m.kind)) continue
    const index = m.vertices < 65536 ? new Uint16Array(raw, m.idx, m.count) : new Uint32Array(raw, m.idx, m.count)
    assert.equal(uneven(index, new Uint8Array(raw, m.info, m.vertices * 4)), 0, `${m.kind} ${m.group}`)
    triangles += m.count / 3
  }
  assert.ok(triangles > 10000)
})
