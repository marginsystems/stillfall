import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, Mesh, PerspectiveCamera, Vector3, Vector4 } from 'three'
import type { Material, Scene, WebGLRenderer } from 'three'
import { drawAllInView } from '../src/view/world/in-view.ts'
import { inView, rangesFor, spansOf, SWAY } from '../src/view/world/spans.ts'

const dice = (seed: number): (() => number) => {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function town(houses: number, faces: number): { pos: Float32Array; index: Uint32Array } {
  const rnd = dice(7)
  const pos: number[] = []
  for (let h = 0; h < houses; h++) {
    const at = [rnd() * 140 - 70, rnd() * 8, rnd() * 140 - 70]
    for (let f = 0; f < faces; f++) {
      const c = at.map((v) => v + rnd() * 4)
      for (let k = 0; k < 3; k++) pos.push(...c.map((v) => v + rnd() * 0.5))
    }
  }
  return { pos: new Float32Array(pos), index: Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) }
}

function look(at: Vector3, yaw: number, pitch: number, fov: number): Matrix4 {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.05, 3000)
  camera.position.copy(at)
  camera.rotation.set(pitch, yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  return new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
}

test('the spans cover every triangle once and in the same order', () => {
  const { pos, index } = town(60, 400)
  const s = spansOf(pos, index)
  let next = 0
  s.starts.forEach((from, i) => {
    assert.equal(from, next)
    assert.equal((from * 2) % 4, 0, 'a 16 bit index has to start at a multiple of 4 bytes')
    next = from + s.counts[i]
  })
  assert.equal(next, index.length)
  assert.ok(s.starts.length > 20)
})

test('no triangle that reaches into the picture is left out', () => {
  const { pos, index } = town(80, 300)
  const s = spansOf(pos, index)
  const ranges = rangesFor(s)
  const rnd = dice(99)
  const v = new Vector4()
  let drawn = 0
  const views = 40
  for (let n = 0; n < views; n++) {
    const eye = new Vector3(rnd() * 120 - 60, 1.7, rnd() * 120 - 60)
    const m = look(eye, rnd() * 6.283, rnd() * 1.2 - 0.6, n % 4 ? 75 : 12)
    inView(s, new Frustum().setFromProjectionMatrix(m).planes, ranges)
    const kept = new Uint8Array(index.length / 3)
    for (let i = 0; i < ranges.size; i++)
      for (let t = 0; t < ranges.counts[i]; t += 3) kept[(ranges.starts[i] + t) / 3] = 1
    drawn += kept.reduce((a, b) => a + b, 0) / kept.length
    for (let t = 0; t < index.length; t += 3) {
      if (kept[t / 3]) continue
      const beyond = [0, 1, 2].map((k) => {
        v.set(pos[index[t + k] * 3], pos[index[t + k] * 3 + 1], pos[index[t + k] * 3 + 2], 1).applyMatrix4(m)
        return [v.x < -v.w, v.x > v.w, v.y < -v.w, v.y > v.w, v.z < -v.w, v.z > v.w]
      })
      assert.ok(beyond[0].some((out, side) => out && beyond[1][side] && beyond[2][side]))
    }
  }
  assert.ok(drawn / views < 0.5, `${((drawn / views) * 100).toFixed(0)}% drawn`)
})

test('neighbours in view are drawn in one go, and nothing in view draws nothing', () => {
  const { pos, index } = town(30, 200)
  const s = spansOf(pos, index)
  const all = inView(s, [], rangesFor(s))
  assert.deepEqual([all.size, all.starts[0], all.counts[0]], [1, 0, index.length])
  const away = new Frustum().setFromProjectionMatrix(look(new Vector3(0, 500, 0), 0, 1.5, 40)).planes
  assert.equal(inView(s, away, all).size, 0)
})

test('ground that sinks in its shader is still found below its place', () => {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1])
  const low = spansOf(pos, [0, 1, 2], 4).boxes
  assert.ok(low[1] < -4 && low[4] > 0)
})

test('a leaf that sways in its shader stays inside its box', () => {
  const { boxes } = spansOf(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 1]), [0, 1, 2])
  for (const a of [0, 2]) assert.ok(boxes[a] < -SWAY && boxes[a + 3] > 1 + SWAY)
})

test('a browser that cannot draw several parts in one go draws the same ones one by one', () => {
  const { pos, index } = town(80, 300)
  const scene = new Mesh(new BufferGeometry())
  scene.geometry.setAttribute('position', new BufferAttribute(pos, 3))
  scene.geometry.setIndex(new BufferAttribute(index, 1))
  const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 3000)
  camera.position.set(0, 1.7, 0)
  camera.updateMatrixWorld()
  drawAllInView(scene)
  const drawn = (several: boolean): { parts: string[]; calls: number } => {
    const parts: string[] = []
    let calls = 0
    const gl = {
      TRIANGLES: 4,
      UNSIGNED_INT: 5125,
      UNSIGNED_SHORT: 5123,
      drawElements(_mode: number, count: number, type: number, offset: number) {
        calls++
        parts.push(`${offset} ${count} ${type}`)
      },
      getExtension: (name: string) =>
        several && name === 'WEBGL_multi_draw'
          ? {
              multiDrawElementsWEBGL(
                ...[, counts, countsFrom, type, offsets, offsetsFrom, size]: [
                  number,
                  Int32Array,
                  number,
                  number,
                  Int32Array,
                  number,
                  number,
                ]
              ) {
                calls++
                for (let i = 0; i < size; i++)
                  parts.push(`${offsets[offsetsFrom + i]} ${counts[countsFrom + i]} ${type}`)
              },
            }
          : null,
    }
    const renderer = { getContext: () => gl, info: { update: () => undefined } } as unknown as WebGLRenderer
    const rest = [new BufferGeometry(), undefined as unknown as Material, undefined as never] as const
    scene.onBeforeRender(renderer, undefined as unknown as Scene, camera, ...rest)
    parts.push(`first ${scene.geometry.drawRange.start} ${scene.geometry.drawRange.count}`)
    scene.onAfterRender(renderer, undefined as unknown as Scene, camera, ...rest)
    return { parts, calls }
  }
  const together = drawn(true)
  const single = drawn(false)
  assert.equal(together.calls, 1)
  assert.ok(single.calls > 5)
  assert.deepEqual(single.parts, together.parts)
})
