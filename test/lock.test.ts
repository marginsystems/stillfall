import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLock } from '../src/game/lock.ts'

type Answer = (options: unknown) => unknown

interface Desk {
  lock: ReturnType<typeof createLock>
  asked: unknown[]
  lost: () => number
  tell: (event: string) => void
  hold: (on: boolean) => void
}

function desk(answer: Answer): Desk {
  const page = new EventTarget()
  const asked: unknown[] = []
  let lost = 0
  const canvas = {
    requestPointerLock(options?: unknown) {
      asked.push(options)
      return answer(options)
    },
  } as unknown as HTMLCanvasElement
  const pointer: { pointerLockElement: HTMLCanvasElement | null } = { pointerLockElement: null }
  const doc = Object.assign(page, pointer, { exitPointerLock: () => undefined })
  Object.assign(globalThis, { document: doc })
  return {
    lock: createLock(canvas, () => lost++),
    asked,
    lost: () => lost,
    tell: (event) => void page.dispatchEvent(new Event(event)),
    hold(on) {
      doc.pointerLockElement = on ? canvas : null
      page.dispatchEvent(new Event('pointerlockchange'))
    },
  }
}

const settle = (): Promise<void> => new Promise((next) => setTimeout(next, 0))
const refusal = (name: string): Error => Object.assign(Error(name), { name })

test('a browser that answers without a promise still tells when it refuses the mouse', () => {
  const { lock, tell, asked } = desk(() => undefined)
  for (let i = 0; i < 2; i++) {
    assert.equal(lock.free, false)
    lock.take()
    tell('pointerlockerror')
  }
  assert.equal(asked.length, 2)
  assert.equal(lock.free, true, 'the player may fire without the lock')
})

test('a browser that answers with a promise and an event counts as one refusal', async () => {
  const { lock, tell } = desk(() => Promise.reject(refusal('SecurityError')))
  lock.take()
  tell('pointerlockerror')
  await settle()
  assert.equal(lock.free, false)
  lock.take()
  tell('pointerlockerror')
  await settle()
  assert.equal(lock.free, true)
})

test('without raw movement the mouse is taken the plain way', async () => {
  const { lock, asked, hold } = desk((options) =>
    options ? Promise.reject(refusal('NotSupportedError')) : Promise.resolve(),
  )
  lock.take()
  await settle()
  assert.deepEqual(asked, [{ unadjustedMovement: true }, undefined])
  hold(true)
  assert.equal(lock.on, true)
  assert.equal(lock.free, false)
})

test('losing the mouse is told once, giving it back is not', () => {
  const { lock, lost, hold } = desk(() => undefined)
  lock.take()
  hold(true)
  hold(false)
  assert.equal(lost(), 1)
  lock.take()
  hold(true)
  lock.drop()
  hold(false)
  assert.equal(lost(), 1)
})

test('only a browser that reads the wish for raw movement is believed to give it', async () => {
  const wished = (options: unknown): boolean =>
    options instanceof Object && 'unadjustedMovement' in options && options.unadjustedMovement === true
  for (const reads of [true, false]) {
    const { lock, hold } = desk((options) => Promise.resolve(reads && wished(options)))
    lock.take()
    hold(true)
    await settle()
    assert.equal(lock.on, true)
    assert.equal(lock.raw, reads)
  }
})
