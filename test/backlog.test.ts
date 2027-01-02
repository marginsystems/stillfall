import assert from 'node:assert/strict'
import test from 'node:test'
import { createBacklog } from '../src/view/render/backlog.ts'

const DONE = 0x9119
const OPEN = 0x9118

function card(): { gl: Parameters<typeof createBacklog>[0]; finish: (n: number) => void; kept: () => number } {
  const states = new Map<WebGLSync, number>()
  return {
    gl: {
      SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
      SYNC_STATUS: 0x9114,
      UNSIGNALED: 0x9118,
      fenceSync() {
        const mark: WebGLSync = {}
        states.set(mark, OPEN)
        return mark
      },
      getSyncParameter: (mark: WebGLSync): number | undefined => states.get(mark),
      deleteSync: (mark) => void (mark && states.delete(mark)),
      flush() {},
    },
    finish(n) {
      for (const mark of [...states.keys()].filter((m) => states.get(m) === OPEN).slice(0, n)) states.set(mark, DONE)
    },
    kept: () => states.size,
  }
}

test('a third picture waits until the card has finished the first', () => {
  const { gl, finish } = card()
  const backlog = createBacklog(gl)
  assert.equal(backlog.full(0), false)
  backlog.add()
  assert.equal(backlog.full(4), false)
  backlog.add()
  for (let now = 8; now < 200; now += 4) assert.equal(backlog.full(now), true)
  finish(1)
  assert.equal(backlog.full(204), false)
})

test('a card that never answers does not stop the game', () => {
  const { gl, kept } = card()
  const backlog = createBacklog(gl)
  let drawn = 0
  for (let now = 0; now < 10000; now += 16)
    if (!backlog.full(now)) {
      backlog.add()
      drawn++
    }
  assert.ok(drawn > 30 && drawn < 50, `${drawn}`)
  assert.ok(kept() <= 2)
})

test('a picture that a new window size has wiped is drawn at once', () => {
  const { gl } = card()
  const backlog = createBacklog(gl)
  backlog.add()
  backlog.add()
  backlog.hurry()
  assert.equal(backlog.full(0), false)
  backlog.add()
  assert.equal(backlog.full(4), true)
})
