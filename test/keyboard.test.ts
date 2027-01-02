import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstKey, defaultBinds, keyName, learnKey } from '../src/binds.ts'
import { closesOnCtrlW, createGuard, keepFromBrowser, learnFrom, TAP_CTRL } from '../src/game/keyboard.ts'

const press = (code: string, more: Partial<KeyboardEvent> = {}): KeyboardEvent =>
  ({ code, key: '', altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...more }) as KeyboardEvent

const forget = (): void => {
  learnKey('KeyA', 'b')
  learnKey('KeyA', 'a')
}

test('in a match the browser gets no key of its own, except the few that belong to it', () => {
  for (const code of ['Slash', 'Quote', 'Space', 'Tab', 'F3', 'F7', 'KeyH'])
    assert.ok(keepFromBrowser(press(code)), `${code} opens something in one browser or another`)
  assert.ok(keepFromBrowser(press('AltLeft', { altKey: true })), 'Alt moves the focus into the menu')
  for (const code of ['Escape', 'F5', 'F11', 'F12', 'MetaLeft']) assert.ok(!keepFromBrowser(press(code)), code)
  assert.ok(!keepFromBrowser(press('KeyR', { metaKey: true })))
  assert.ok(!keepFromBrowser(press('F4', { altKey: true })))
})

test('whoever holds Ctrl is told once, and W does not close the tab without a question', () => {
  const said: string[] = []
  const guard = createGuard('Win32', (text) => said.push(text))
  assert.equal(guard.stays(true), false)
  guard.seen(press('ControlLeft', { ctrlKey: true }))
  guard.seen(press('KeyW', { ctrlKey: true }))
  assert.deepEqual(said, [TAP_CTRL])
  assert.equal(guard.stays(true), true)
  assert.equal(guard.stays(false), false, 'outside a match the tab closes at once')
  guard.seen(press('ControlLeft'))
  assert.equal(guard.stays(true), false)
})

test('on a Mac Ctrl with W closes nothing, so nothing is said', () => {
  assert.ok(!closesOnCtrlW('MacIntel'))
  const guard = createGuard('MacIntel', () => assert.fail('no warning is due'))
  guard.seen(press('ControlLeft', { ctrlKey: true }))
  assert.equal(guard.stays(true), false)
})

test('one key is enough to know a French or a German keyboard', () => {
  assert.equal(firstKey(defaultBinds(), 'slow'), 'Q')
  assert.ok(learnKey('KeyW', 'z'))
  assert.deepEqual(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyZ'].map(keyName), ['Z', 'Q', 'S', 'D', 'A', 'W'])
  assert.equal(firstKey(defaultBinds(), 'slow'), 'A')
  assert.ok(learnKey('KeyW', 'w'), 'the player went back to an English one')
  assert.deepEqual(['KeyW', 'KeyA', 'KeyQ', 'KeyZ'].map(keyName), ['W', 'A', 'Q', 'Z'])
  assert.ok(learnKey('KeyY', 'z'))
  assert.equal(keyName('KeyZ'), 'Y')
  forget()
})

test('what is not printed on a key does not rename it', () => {
  for (const [code, key] of [
    ['KeyQ', 'й'],
    ['KeyE', 'Dead'],
    ['KeyQ', 'q'],
    ['KeyQ', 'Q'],
    ['Digit1', '&'],
    ['Space', ' '],
    ['ArrowUp', 'x'],
  ])
    assert.equal(learnKey(code, key), false, `${code} ${key}`)
  assert.equal(learnKey('Slash', '?', true), false)
  assert.equal(keyName('KeyQ'), 'Q')
})

test('the names follow the keys the player presses, and the map of the browser where there is one', async () => {
  const page = new EventTarget()
  let changes = 0
  const type = (e: KeyboardEvent): void => void page.dispatchEvent(Object.assign(new Event('keydown'), e))
  learnFrom(page, undefined, () => changes++)
  type(press('KeyD', { key: 'd' }))
  type(press('KeyQ', { key: 'a', ctrlKey: true }))
  assert.equal(changes, 0)
  type(press('KeyQ', { key: 'a' }))
  type(press('KeyQ', { key: 'a' }))
  assert.equal(changes, 1)
  forget()
  learnFrom(new EventTarget(), { getLayoutMap: () => Promise.resolve(new Map([['KeyZ', 'y']])) }, () => changes++)
  learnFrom(new EventTarget(), { getLayoutMap: () => Promise.reject(Error('not in a frame')) }, () => changes++)
  await new Promise((next) => setTimeout(next, 0))
  assert.equal(changes, 2)
  assert.equal(keyName('KeyY'), 'Z')
  forget()
})
