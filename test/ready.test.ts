import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Mesh } from 'three'
import type { WebGLRenderer } from 'three'
import { builtSoFar, drawn, inGroups, readiness } from '../src/view/render/ready.ts'

class Program {
  asked = 0
  readonly after: number
  constructor(after: number) {
    this.after = after
  }
}

function desk(programs: Program[]): WebGLRenderer {
  const gl = {
    getExtension: () => ({}),
    getProgramParameter: (program: Program) => ++program.asked > program.after,
  }
  return {
    getContext: () => gl,
    info: { programs: programs.map((program) => ({ program })) },
  } as unknown as WebGLRenderer
}

test('the oldest shader is asked until it is there, and a finished one never again', async () => {
  Object.assign(globalThis, { WebGLProgram: Program })
  const programs = [new Program(2), new Program(0), new Program(1)]
  await builtSoFar(desk(programs))
  assert.deepEqual(
    programs.map((p) => p.asked),
    [3, 1, 2],
  )
  const ready = readiness(desk([]))
  const one = new Program(0)
  assert.ok(ready(one) && ready(one))
  assert.equal(one.asked, 1)
})

test('a browser that cannot say so is not made to wait for it, a mark behind the shaders tells', async () => {
  Object.assign(globalThis, { WebGLProgram: Program })
  let passed = false
  const log: string[] = []
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    SYNC_STATUS: 2,
    UNSIGNALED: 3,
    getExtension: () => null,
    getProgramParameter: () => assert.fail('this question stops the page until the answer is there'),
    fenceSync: () => (log.push('mark'), {}),
    flush: () => undefined,
    getSyncParameter: () => (passed ? 4 : 3),
    deleteSync: () => log.push('gone'),
  }
  const ready = readiness({ getContext: () => gl } as unknown as WebGLRenderer)
  const early = [new Program(0), new Program(0)]
  assert.deepEqual(early.map(ready), [false, false])
  assert.deepEqual(log, ['mark'], 'one mark is enough for all shaders asked about together')
  await Promise.resolve()
  const late = new Program(0)
  assert.equal(ready(late), false)
  assert.equal(log.length, 2, 'a shader that came later stands behind a mark of its own')
  passed = true
  assert.deepEqual([...early, late].map(ready), [true, true, true])
  assert.deepEqual(log, ['mark', 'mark', 'gone', 'gone'])
  assert.deepEqual([...early, late].map(ready), [true, true, true])
  await builtSoFar({ getContext: () => gl, info: { programs: [] } } as unknown as WebGLRenderer)
  assert.deepEqual(log.slice(4), ['mark', 'gone'])
})

test('a browser that makes no mark either goes straight on', () => {
  Object.assign(globalThis, { WebGLProgram: Program })
  const gl = { getExtension: () => null, fenceSync: () => null, flush: () => undefined }
  assert.ok(readiness({ getContext: () => gl } as unknown as WebGLRenderer)(new Program(9)))
})

test('the title waits until the graphics card has drawn everything asked of it', async () => {
  const log: string[] = []
  let left = 3
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    SYNC_STATUS: 2,
    UNSIGNALED: 3,
    fenceSync: () => (log.push('mark'), {}),
    flush: () => log.push('flush'),
    getSyncParameter: () => (left-- > 0 ? 3 : 4),
    deleteSync: () => log.push('done'),
  }
  await drawn({ getContext: () => gl } as unknown as WebGLRenderer)
  assert.equal(left, -1)
  assert.deepEqual(log, ['mark', 'flush', 'done'])
  await drawn({ getContext: () => ({ ...gl, fenceSync: () => null }) } as unknown as WebGLRenderer)
  assert.equal(log.length, 3)
})

test('the first picture is drawn a few things at a time, each once, and everything shows again', async () => {
  let open = 0
  let most = 0
  let asked = 0
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    SYNC_STATUS: 2,
    UNSIGNALED: 3,
    fenceSync: () => {
      most = Math.max(most, ++open)
      return {}
    },
    flush: () => undefined,
    getSyncParameter: () => (++asked % 3 ? 3 : 4),
    deleteSync: () => open--,
  }
  const scene = new Group()
  const meshes = Array.from({ length: 50 }, (_, i) => {
    const mesh = new Mesh()
    mesh.layers.set(i % 3)
    scene.add(new Group().add(mesh))
    return mesh
  })
  const shown: number[] = []
  const renderer = { getContext: () => gl } as unknown as WebGLRenderer
  const masks = meshes.map((m) => m.layers.mask)
  await inGroups(renderer, scene, () => meshes.forEach((m, i) => m.layers.mask && shown.push(i)))
  assert.deepEqual(
    shown,
    meshes.map((_, i) => i),
  )
  assert.deepEqual(
    meshes.map((m) => m.layers.mask),
    masks,
  )
  assert.equal(open, 0)
  assert.equal(most, 3)
  await assert.rejects(
    inGroups(renderer, scene, () => {
      throw Error('lost')
    }),
    /lost/,
  )
  assert.deepEqual(
    meshes.map((m) => m.layers.mask),
    masks,
  )
})

test('a card that never answers does not keep the player out', async () => {
  const real = performance.now.bind(performance)
  let passed = 0
  performance.now = () => real() + (passed += 400)
  const gl = {
    UNSIGNALED: 3,
    fenceSync: () => ({}),
    flush: () => undefined,
    getSyncParameter: () => 3,
    deleteSync: () => undefined,
  }
  const scene = new Group()
  for (let i = 0; i < 90; i++) scene.add(new Mesh())
  try {
    await inGroups({ getContext: () => gl } as unknown as WebGLRenderer, scene, () => undefined)
  } finally {
    performance.now = real
  }
  assert.ok(scene.children.every((o) => o.layers.mask === 1))
})
