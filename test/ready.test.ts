import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { WebGLRenderer } from 'three'
import { builtSoFar, drawn, readiness } from '../src/view/render/ready.ts'

class Program {
  asked = 0
  readonly after: number
  constructor(after: number) {
    this.after = after
  }
}

function desk(parallel: boolean, programs: Program[]): WebGLRenderer {
  const gl = {
    getExtension: () => (parallel ? {} : null),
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
  await builtSoFar(desk(true, programs))
  assert.deepEqual(
    programs.map((p) => p.asked),
    [3, 1, 2],
  )
  const ready = readiness(desk(true, []))
  const one = new Program(0)
  assert.ok(ready(one) && ready(one))
  assert.equal(one.asked, 1)
})

test('a browser that cannot say so is not asked', () => {
  Object.assign(globalThis, { WebGLProgram: Program })
  const one = new Program(9)
  assert.ok(readiness(desk(false, []))(one))
  assert.equal(one.asked, 0)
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
