import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { LightInfo, PropLibrary, SceneInfo } from '../src/view/world/format.ts'
import { GRAIN, KIND, straighten } from '../src/view/world/lanes.ts'
import { flatSky, inLanes, motionRows, orderly, rowsOf } from '../tools/lanes.ts'
import type { Row } from '../tools/lanes.ts'

const WORLD = 'public/world'
const loose = (data: Buffer): ArrayBuffer => new Uint8Array(data).buffer
const json = (name: string): unknown => JSON.parse(readFileSync(`${WORLD}/${name}`, 'utf8'))
const open = (name: string): Buffer => inflateSync(readFileSync(`${WORLD}/${name}`))
const again = async (raw: Buffer, rows: readonly Row[]): Promise<Buffer> =>
  Buffer.from(await straighten(loose(await inLanes(raw, rows))))

test('the geometry of the town comes back, its places and pictures closer than a hundredth of a millimetre', async () => {
  const { meshes } = json('scene.json') as SceneInfo
  const raw = open('scene.bin')
  const back = await again(raw, meshes.flatMap(rowsOf))
  assert.equal(back.length, raw.length)
  for (const { at, stride, count, kind } of meshes.flatMap(rowsOf)) {
    const [before, after] = [raw, back].map((data) => data.subarray(at, at + stride * count))
    if (kind === KIND.bytes) {
      assert.ok(before.equals(after))
      continue
    }
    const [a, b] = [before, after].map((data) => new Float32Array(loose(data)))
    assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 0.5 / GRAIN))
  }
})

test('points that met before packing still meet', async () => {
  const raw = Buffer.from(Float32Array.of(-13.507, 0, 43.6, 1.1, 2.2, 3.3, -13.507, 0, 43.6).buffer)
  const back = new Float32Array(
    loose(await again(raw, [{ kind: KIND.welded | KIND.floats, at: 0, stride: 12, count: 3 }])),
  )
  assert.deepEqual([...back.subarray(0, 3)], [...back.subarray(6)])
})

test('every prop keeps its triangles with their corners to the byte', async () => {
  const library = json('props.json') as PropLibrary
  const raw = open('props.bin')
  const { raw: sorted, rows } = orderly(raw, library)
  const back = await again(sorted, rows)
  for (const { vertices, count, wide, pos, nor, uv, idx } of Object.values(library.props).flatMap((p) => p.parts)) {
    const corner = (data: Buffer, i: number): string => {
      const v = wide ? data.readUInt32LE(idx + i * 4) : data.readUInt16LE(idx + i * 2)
      assert.ok(v < vertices)
      const parts = [data.subarray(pos + v * 6, pos + v * 6 + 6), data.subarray(nor + v * 3, nor + v * 3 + 3)]
      return [...parts, data.subarray(uv + v * 4, uv + v * 4 + 4)].map((part) => part.toString('hex')).join()
    }
    const triangles = (data: Buffer): string[] =>
      Array.from({ length: count / 3 }, (_, t) => {
        const all = [0, 1, 2].map((k) => corner(data, t * 3 + k))
        const first = all.indexOf([...all].sort()[0])
        return [0, 1, 2].map((k) => all[(first + k) % 3]).join()
      }).sort()
    assert.deepEqual(triangles(back), triangles(raw))
  }
})

test('the baked light comes back to the byte', async () => {
  const { volume } = json('light.json') as LightInfo
  const raw = open('probes.bin')
  const all = { kind: KIND.picture, at: 0, stride: 3, count: raw.length / 3, line: volume[0] * volume[1] }
  assert.ok((await again(raw, [all])).equals(raw))
})

test('the motions of the soldiers come back to the byte', async () => {
  const raw = readFileSync('public/soldiers/motion.bin')
  assert.ok((await again(raw, motionRows(raw))).equals(raw))
})

test('the light of the sky is the same picture', async () => {
  const file = readFileSync(`${WORLD}/sky.hdr`)
  const { raw, rows } = flatSky(file)
  const [before, after] = [file, await again(raw, rows)].map((data) => new HDRLoader().parse(loose(data)))
  assert.deepEqual([after.width, after.height, after.type], [before.width, before.height, before.type])
  assert.deepEqual(after.data, before.data)
})

test('a file that was never packed passes through as it is', async () => {
  const raw = loose(Buffer.from(Float32Array.of(-13.5, 0, 43.6, 1).buffer))
  assert.equal(await straighten(raw), raw)
})
