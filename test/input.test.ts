import assert from 'node:assert/strict'
import test from 'node:test'
import { bindable, defaultBinds, keyName, readBinds, rebind } from '../src/binds.ts'
import { createInput } from '../src/input.ts'

test('opposite keys cancel and both layouts work', () => {
  const k = createInput()
  k.press('KeyD')
  k.press('ArrowUp')
  assert.deepEqual([k.read().right, k.read().forward], [1, 1])
  k.press('KeyA')
  assert.equal(k.read().right, 0)
})

test('a short tap survives until the next step and counts once', () => {
  const k = createInput()
  k.press('Mouse0')
  k.release('Mouse0')
  k.press('KeyQ')
  const c = k.read()
  assert.ok(c.fire && c.slow)
  const d = k.read()
  assert.ok(!d.fire && !d.slow)
})

test('losing focus lets go of every key', () => {
  const k = createInput()
  k.press('KeyW')
  k.clear()
  assert.equal(k.read().forward, 0)
  assert.equal(k.press('F5'), false)
})

test('aiming slows the look', () => {
  const k = createInput()
  k.look(100, 0, 2)
  assert.ok(Math.abs(k.yaw + 0.11) < 1e-9)
})

test('the sensitivity while aiming comes in with the aim and leaves the hip alone', () => {
  const k = createInput()
  k.aimSensitivity = 0.5
  k.look(100, 0, 1)
  assert.ok(Math.abs(k.yaw + 0.22) < 1e-9)
  k.look(100, 0, 1, 1)
  assert.ok(Math.abs(k.yaw + 0.33) < 1e-9)
  k.look(100, 0, 1, 0.5)
  assert.ok(Math.abs(k.yaw + 0.495) < 1e-9)
})

test('Z toggles aim while the right button holds it', () => {
  const k = createInput()
  k.press('KeyZ')
  k.release('KeyZ')
  k.press('Mouse0')
  const c = k.read()
  assert.ok(c.aim && c.fire)
  k.release('Mouse0')
  k.press('ShiftLeft')
  assert.ok(k.read().hold)
  k.release('ShiftLeft')
  k.press('KeyZ')
  assert.equal(k.read().aim, false)
  k.release('KeyZ')
  k.press('Mouse2')
  assert.ok(k.read().aim)
  k.release('Mouse2')
  assert.equal(k.read().aim, false)
  k.aimMode = 'hold'
  k.press('KeyZ')
  assert.ok(k.read().aim)
  k.release('KeyZ')
  assert.equal(k.read().aim, false)
})

test('a rebound key takes over and swaps with its old owner', () => {
  const b = rebind(defaultBinds(), 'aim', 1, 'KeyR')
  assert.deepEqual(b.reload, ['KeyZ', ''])
  const k = createInput()
  k.bind(b)
  k.press('KeyR')
  assert.ok(k.read().aim)
  k.press('KeyZ')
  const c = k.read()
  assert.ok(c.reload && !c.aim)
  k.wheelSwap = false
  k.wheel(1)
  assert.equal(k.read().swap, 0)
})

test('saved bindings drop reserved and repeated keys', () => {
  const b = readBinds({ aim: ['KeyV', 'Escape'], fire: ['KeyV', 7] })
  assert.deepEqual(b.aim, ['KeyV', ''])
  assert.deepEqual(b.fire, ['', ''])
  assert.equal(keyName('KeyV'), 'V')
  assert.equal(bindable('KeyP'), false)
})

test('keys 4 and 5 pick the new weapons, also with older saved binds', () => {
  const k = createInput()
  k.press('Digit4')
  assert.equal(k.read().slot, 3)
  k.press('Digit5')
  assert.equal(k.read().slot, 4)
  const old = readBinds({ reload: ['Digit4', ''] })
  assert.deepEqual(old.reload, ['Digit4', ''])
  assert.deepEqual(old.slot4, ['', ''])
  assert.deepEqual(old.slot5, ['Digit5', ''])
})

test('one key strikes once for each press, and 6 takes the knife', () => {
  const k = createInput()
  k.press('KeyV')
  assert.equal(k.read().melee, true)
  assert.equal(k.read().melee, false)
  k.release('KeyV')
  k.press('KeyF')
  assert.equal(k.read().melee, true)
  k.press('Digit6')
  assert.equal(k.read().slot, 5)
  const old = readBinds({ reload: ['KeyV', ''] })
  assert.deepEqual(old.melee, ['', 'KeyF'])
  assert.deepEqual(old.slot6, ['Digit6', ''])
})

test('G throws the frag and E the second kind, which B changes', () => {
  const k = createInput()
  k.press('KeyG')
  assert.equal(k.read().lob, 'frag')
  assert.equal(k.read().lob, 'frag')
  k.release('KeyG')
  assert.equal(k.read().lob, null)
  k.press('KeyE')
  k.release('KeyE')
  assert.equal(k.read().lob, 'flash')
  assert.equal(k.read().lob, null)
  k.press('KeyB')
  k.release('KeyB')
  k.press('KeyE')
  assert.equal(k.read().lob, 'smoke')
  assert.equal(k.second, 'smoke')
})

test('keys saved before there were grenades make room for them, own choices stay', () => {
  const { frag, second, change, ...old } = defaultBinds()
  assert.deepEqual([frag[0], second[0], change[0]], ['KeyG', 'KeyE', 'KeyB'])
  const now = readBinds({ ...old, slow: ['KeyQ', 'KeyE'], swap: ['KeyX', 'KeyG'] })
  assert.deepEqual(
    [now.slow, now.swap],
    [
      ['KeyQ', ''],
      ['KeyX', ''],
    ],
  )
  assert.deepEqual([now.frag[0], now.second[0]], ['KeyG', 'KeyE'])
  const mine = readBinds({ ...old, slow: ['KeyE', ''] })
  assert.deepEqual([mine.slow[0], mine.second[0]], ['KeyE', ''])
})
