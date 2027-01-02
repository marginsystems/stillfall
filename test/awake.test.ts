import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepAwake } from '../src/audio/awake.ts'

interface Strict {
  state: AudioContextState
  asked: number
  resume(): Promise<void>
}

let pressing = false

const strict = (): Strict => ({
  state: 'suspended',
  asked: 0,
  resume() {
    this.asked++
    if (pressing) this.state = 'running'
    return pressing ? Promise.resolve() : Promise.reject(Error('no press'))
  },
})

function press(page: EventTarget, name: string): void {
  pressing = true
  page.dispatchEvent(new Event(name))
  pressing = false
}

test('sound asked for inside the press plays, however long its files take', () => {
  const ctx = strict()
  pressing = true
  keepAwake(ctx, new EventTarget())
  pressing = false
  assert.equal(ctx.state, 'running')
})

test('sound that started without a press wakes on the next one, whichever it is', () => {
  for (const name of ['pointerdown', 'mousedown', 'keydown', 'touchend']) {
    const page = new EventTarget()
    const ctx = strict()
    keepAwake(ctx, page)
    assert.equal(ctx.state, 'suspended')
    press(page, name)
    assert.equal(ctx.state, 'running', name)
  }
})

test('sound that the system took away comes back, and a closed one is left alone', () => {
  const page = new EventTarget()
  const ctx = strict()
  keepAwake(ctx, page)
  press(page, 'keydown')
  const before = ctx.asked
  press(page, 'keydown')
  assert.equal(ctx.asked, before)
  ctx.state = 'suspended'
  press(page, 'keydown')
  assert.equal(ctx.state, 'running')
  ctx.state = 'closed'
  press(page, 'keydown')
  assert.equal(ctx.asked, before + 1)
})
