import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createIntent } from '../src/ui/early.ts'

function loading() {
  const mouse = { held: false }
  const shown: boolean[] = []
  const hands = {
    take() {
      mouse.held = true
    },
    drop() {
      mouse.held = false
    },
  }
  return { mouse, shown, intent: createIntent(hands, (on) => shown.push(on)) }
}

test('one press while the clock turns takes the mouse and starts the match when the town is ready', () => {
  const { mouse, shown, intent } = loading()
  intent.press()
  assert.equal(mouse.held, true)
  assert.deepEqual(shown, [true])
  assert.equal(intent.close(false), true)
  assert.equal(mouse.held, true)
})

test('without a press the title comes', () => {
  const { shown, intent } = loading()
  assert.equal(intent.close(false), false)
  assert.deepEqual(shown, [])
})

test('a second press and a lost mouse both take it back', () => {
  const { mouse, shown, intent } = loading()
  intent.press()
  intent.press()
  assert.equal(mouse.held, false)
  intent.press()
  intent.drop()
  intent.drop()
  assert.deepEqual(shown, [true, false, true, false])
  assert.equal(intent.close(false), false)
})

test('nobody finds a match that began in a hidden tab', () => {
  const { mouse, intent } = loading()
  intent.press()
  assert.equal(intent.close(true), false)
  assert.equal(mouse.held, false)
})

test('a press after the end changes nothing', () => {
  const { shown, intent } = loading()
  intent.close(false)
  intent.press()
  assert.deepEqual(shown, [])
})

test('the page brings the button hidden, and it waits inside the loading screen', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  const load = page.slice(page.indexOf('<section id="load">'))
  assert.match(load, /<div id="early" hidden>\s*<button class="primary" aria-pressed="false">/)
})
