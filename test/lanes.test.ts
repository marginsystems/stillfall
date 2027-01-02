import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import type { SceneInfo } from '../src/view/world/format.ts'
import { straighten } from '../src/view/world/lanes.ts'
import { inLanes } from '../tools/lanes.ts'

const loose = (data: Buffer): ArrayBuffer => new Uint8Array(data).buffer

test('the geometry of the town comes back to the byte', () => {
  const { meshes } = JSON.parse(readFileSync('public/world/scene.json', 'utf8')) as SceneInfo
  const raw = inflateSync(readFileSync('public/world/scene.bin'))
  const packed = inLanes(raw, meshes)
  assert.ok(!packed.subarray(-raw.length).equals(raw))
  assert.ok(Buffer.from(straighten(loose(packed))).equals(raw))
})

test('geometry that was never packed passes through as it is', () => {
  const raw = loose(Buffer.from(Float32Array.of(-13.5, 0, 43.6, 1).buffer))
  assert.equal(straighten(raw), raw)
})
