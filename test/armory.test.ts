import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LOADOUT } from '../src/sim/weapons.ts'
import { statsOf } from '../src/ui/armory/stats.ts'
import { createFramer, frameOf, HALF } from '../src/view/armory/frame.ts'
import type { Room } from '../src/view/armory/frame.ts'
import { createTurn, nearestTurn } from '../src/view/armory/turn.ts'
import type { Turn, View } from '../src/view/armory/turn.ts'

const WHOLE: View = { yaw: 1.84, pitch: 0.16, wide: 0.9, at: [0, 0, -0.2], roams: true }
const SCOPE: View = { yaw: 2.06, pitch: 0.24, wide: 0.42, at: [0, 0.08, -0.1], roams: false }
const STEP = 1 / 60

function run(turn: Turn, seconds: number): { farthest: number } {
  let farthest = 0
  for (let t = 0; t < seconds; t += STEP) {
    const was = turn.yaw
    turn.step(STEP)
    farthest = Math.max(farthest, Math.abs(turn.yaw - was))
  }
  return { farthest }
}

test('the weapon keeps turning after a throw and comes to rest', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  for (let i = 0; i < 12; i++) {
    turn.drag(0.05, 0, STEP)
    turn.step(STEP)
  }
  turn.drop()
  const thrown = turn.yaw
  run(turn, 0.2)
  assert.ok(turn.yaw > thrown + 0.2)
  run(turn, 3)
  const rest = turn.yaw
  run(turn, 1)
  assert.ok(Math.abs(turn.yaw - rest) < 0.01)
})

test('a hand that stops before it lets go throws nothing', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  turn.drag(0.3, 0, STEP)
  run(turn, 0.2)
  turn.drop()
  const at = turn.yaw
  run(turn, 1)
  assert.ok(Math.abs(turn.yaw - at) < 1e-6)
})

test('a mount is reached within a second and a half, by the short way, without a jump', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  for (let i = 0; i < 40; i++) turn.drag(0.2, 0, STEP)
  turn.drop()
  run(turn, 3)
  const from = turn.yaw
  turn.show(SCOPE)
  const { farthest } = run(turn, 1.5)
  assert.ok(Math.abs(turn.yaw - from) <= Math.PI + 0.05)
  assert.ok(Math.abs(turn.yaw - nearestTurn(from, SCOPE.yaw)) < 0.02)
  assert.ok(Math.abs(turn.wide - SCOPE.wide) < 0.01)
  assert.ok(farthest < 0.16)
})

test('it turns by itself only when nobody touches it, and not for people who asked for less motion', () => {
  const lively = createTurn(WHOLE, { still: false })
  const still = createTurn(WHOLE, { still: true })
  const first = run(lively, 3)
  assert.ok(first.farthest < 1e-3)
  const later = run(lively, 6)
  run(still, 9)
  assert.ok(Math.abs(lively.yaw - WHOLE.yaw) > 0.2)
  assert.ok(later.farthest < 0.004)
  assert.ok(Math.abs(still.yaw - WHOLE.yaw) < 1e-3)
})

test('left alone it shows its side and never turns its end to the player', () => {
  const turn = createTurn(WHOLE, { still: false })
  for (let t = 0; t < 120; t += STEP) {
    turn.step(STEP)
    assert.ok(Math.abs(Math.sin(turn.yaw)) > 0.7, `${turn.yaw} after ${t} s`)
  }
})

const LONG = 0.45
const HIGH = 0.14
const RIFLE: View = { ...WHOLE, half: [0.03, HIGH, LONG] }
const ROOMS: readonly Room[] = [
  { width: 1211, height: 908, left: 311, right: 275, top: 84, bottom: 60 },
  { width: 1280, height: 720, left: 312, right: 276, top: 76, bottom: 50 },
  { width: 1600, height: 900, left: 319, right: 283, top: 83, bottom: 54 },
  { width: 793, height: 446, left: 246, right: 206, top: 62, bottom: 40 },
  { width: 1720, height: 960, left: 322, right: 286, top: 84, bottom: 56 },
  { width: 420, height: 900, left: 12, right: 12, top: 380, bottom: 340 },
]

test('the weapon fills the room between the columns in every window', () => {
  for (const room of ROOMS) {
    const { scale, x, y } = frameOf(RIFLE, room)
    const away = room.height / scale
    let wide = 0
    let tall = 0
    for (const end of [-LONG, LONG])
      for (const top of [-HIGH, HIGH]) {
        const deep = end * Math.cos(RIFLE.yaw)
        const near = away - top * Math.sin(RIFLE.pitch) - deep * Math.cos(RIFLE.pitch)
        const ray = room.height / (2 * HALF) / near
        wide = Math.max(wide, Math.abs(end * Math.sin(RIFLE.yaw)) * ray * 2)
        tall = Math.max(tall, Math.abs(top * Math.cos(RIFLE.pitch) - deep * Math.sin(RIFLE.pitch)) * ray * 2)
      }
    const w = room.width - room.left - room.right
    const h = room.height - room.top - room.bottom
    const told = `${room.width}: ${wide} x ${tall} in ${w} x ${h}`
    assert.ok(wide <= w && tall <= h, told)
    assert.ok(wide > w * 0.88 || tall > h * 0.88, told)
    assert.equal(x, room.left + w / 2)
    assert.equal(y, room.top + h / 2)
  }
})

test('a new window size moves the camera softly', () => {
  const framer = createFramer()
  framer.rest(frameOf(RIFLE, ROOMS[1]))
  const goal = frameOf(RIFLE, ROOMS[4])
  const whole = Math.abs(goal.x - framer.now.x)
  for (let t = 0; t < 2; t += STEP) {
    const was = framer.now
    framer.step(STEP, goal)
    assert.ok(Math.abs(framer.now.x - was.x) < whole * 0.06)
    assert.ok(Math.abs(framer.now.scale / was.scale - 1) < 0.05)
  }
  assert.ok(Math.abs(framer.now.x - goal.x) < 1)
  assert.ok(Math.abs(framer.now.scale / goal.scale - 1) < 0.01)
})

test('a part that arrives on its own leaves the angle to the player', () => {
  const turn = createTurn(WHOLE, { still: true })
  turn.grab()
  turn.drag(1.2, 0.3, STEP)
  run(turn, 0.2)
  turn.drop()
  const { yaw, pitch } = turn
  turn.resize({ ...WHOLE, wide: 1.1, at: [0, 0.05, -0.25] })
  run(turn, 2)
  assert.ok(Math.abs(turn.yaw - yaw) < 1e-6 && Math.abs(turn.pitch - pitch) < 1e-6)
  assert.ok(Math.abs(turn.wide - 1.1) < 0.01 && Math.abs(turn.at[2] + 0.25) < 0.01)
})

test('the wheel and the tilt stay within limits', () => {
  const turn = createTurn(WHOLE, { still: true })
  for (let i = 0; i < 90; i++) turn.zoom(-1)
  run(turn, 2)
  assert.ok(turn.close > 0.4 && turn.close < 0.5)
  for (let i = 0; i < 90; i++) turn.zoom(1)
  for (let i = 0; i < 30; i++) turn.nudge(0, 1)
  run(turn, 4)
  assert.ok(turn.close < 1.35)
  assert.ok(turn.pitch < 1.15)
})

test('every weapon has five numbers that fit on their bars', () => {
  for (const arm of LOADOUT) {
    const stats = statsOf(arm, {})
    assert.equal(stats.length, 5)
    for (const s of stats) assert.ok(s.share > 0 && s.share <= 1 && s.text !== '', `${arm} ${s.id}`)
  }
})

test('a brake shows less recoil and a long magazine more rounds', () => {
  const plain = statsOf('carbine', {})
  const full = statsOf('carbine', { muzzle: 'brake', magazine: 'mainspring' })
  assert.ok(full[2].value < plain[2].value)
  assert.equal(full[4].text, '45')
})
