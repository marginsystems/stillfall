import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createDial, MINUTE_SWEEP, shareOf } from '../src/ui/dial.ts'
import { inAir, land, leavesOf, restsAt, tilt, turnCell, turnsTo } from '../src/ui/drum.ts'
import type { Cell } from '../src/ui/drum.ts'
import { CRISP, LIVELY, SOFT, springAt, springTime } from '../src/ui/spring.ts'

const REST = { at: 0, speed: 0 }

test('a spring keeps its place and speed when its goal changes half way', () => {
  for (const s of [SOFT, CRISP, LIVELY, { stiffness: 100, damping: 20 }]) {
    const cut = springAt(s, REST, 1, 0.09)
    assert.ok(cut.speed > 0)
    const next = springAt(s, cut, 0, 0)
    assert.ok(Math.abs(next.at - cut.at) < 1e-9)
    assert.ok(Math.abs(next.speed - cut.speed) < 1e-6)
  }
})

test('the speed of a spring is the slope of its place', () => {
  for (const s of [SOFT, CRISP, LIVELY, { stiffness: 100, damping: 20 }]) {
    const from = { at: -3, speed: 4 }
    const h = 1e-5
    for (const t of [0.02, 0.1, 0.3]) {
      const slope = (springAt(s, from, 1, t + h).at - springAt(s, from, 1, t - h).at) / (2 * h)
      assert.ok(Math.abs(slope - springAt(s, from, 1, t).speed) < 1e-3)
    }
  }
})

test('every spring of the menus is at rest within a second', () => {
  for (const s of [SOFT, CRISP, LIVELY]) {
    const end = springTime(s, { at: -26, speed: 0 }, 0, 0.1)
    assert.ok(end < 1)
    assert.ok(Math.abs(springAt(s, { at: -26, speed: 0 }, 0, end).at) < 0.1)
  }
})

class Part {
  readonly style: Record<string, string> = {}
  readonly hands = new Map<string, Part[]>()
  readonly transform: string
  frames: Keyframe[] = []

  constructor(transform = '') {
    this.transform = transform
  }

  setAttribute(): void {
    return
  }

  querySelectorAll(name: string): Part[] {
    return this.hands.get(name) ?? []
  }

  animate(frames: Keyframe[]): { cancel(): void } {
    this.frames = frames
    return { cancel: () => undefined }
  }
}

const turnOf = (transform: unknown): number => Number(/rotate\((.+)deg\)/.exec(String(transform))?.[1])

class Matrix {
  readonly a: number
  readonly b: number

  constructor(transform: string) {
    const angle = (turnOf(transform) * Math.PI) / 180
    this.a = Math.cos(angle)
    this.b = Math.sin(angle)
  }
}

test('the dial turns both hands from 7:00 and brings them to rest at 7:42', () => {
  const picture = readFileSync(new URL('../src/ui/clock/clock.py', import.meta.url), 'utf8')
  const [hourAt, minuteAt] = (/HOUR_TURN, MINUTE_TURN = (.+)/.exec(picture)?.[1] ?? '').split(',').map(Number)
  const minute = new Part(`rotate(${-MINUTE_SWEEP}deg)`)
  const hour = new Part()
  const page = new Part()
  page.hands.set('.minute', [minute]).set('.hour', [hour])
  Object.assign(globalThis, {
    HTMLElement: Part,
    DOMMatrixReadOnly: Matrix,
    document: { getElementById: () => page },
    getComputedStyle: (e: Part) => e,
    matchMedia: () => ({ matches: true }),
  })
  const times = (): number[] => {
    const late = minute.frames.map((f) => (minuteAt + turnOf(f.transform)) / 6)
    const hours = hour.frames.map((f) => (hourAt + turnOf(f.transform)) / 30)
    late.forEach((m, i) => assert.ok(Math.abs((hours[i] - 7) * 60 - m) < 0.01))
    return late
  }
  const dial = createDial()
  dial.turn(0.5, 0.6)
  const first = times()
  assert.ok(Math.abs(first[0]) < 0.01)
  assert.ok(first.every((m, i) => m >= (first[i - 1] ?? 0) - 0.01 && m < 0.6 * 42))
  dial.stop()
  assert.ok(Math.abs((times().at(-1) ?? 0) - 42) < 0.01)
})

test('the script takes over the hand where the style sheet left it', () => {
  for (const share of [0, 0.05, 0.4, 0.75, 1]) {
    const degrees = (share - 1) * MINUTE_SWEEP
    const read = degrees < -180 ? degrees + 360 : degrees
    assert.ok(Math.abs(shareOf(read) - share) < 1e-9)
  }
  assert.equal(shareOf(107), 0)
  assert.equal(shareOf(0.001), 1)
  assert.equal(shareOf(270 - MINUTE_SWEEP), 1)
})

test('a flap drum turns forward only and stops at the wanted letter', () => {
  assert.deepEqual(turnsTo('A', 'D', 9), ['A', 'B', 'C', 'D'])
  assert.deepEqual(turnsTo('8', '1', 9), ['8', '9', ' ', '0', '1'])
  assert.deepEqual(turnsTo(' ', 'S', 3), [' ', 'Q', 'R', 'S'])
  assert.equal(turnsTo('L', 'L', 4).at(-1), 'L')
  assert.deepEqual(turnsTo('L', 'L', 0), ['L'])
  for (const c of 'STILLFALL PAUSED VICTORY DEFEAT 0123456789') assert.equal(turnsTo(' ', c, 5).at(-1), c)
})

test('a full roll turns the same number of leaves for every digit', () => {
  for (const now of ' 0123456789')
    for (const want of '0123456789')
      for (const leaves of [1, 6, 11, 16]) {
        const turns = turnsTo(now, want, leaves, true)
        assert.deepEqual([turns.length, turns[0], turns.at(-1)], [leaves + 1, now, want])
      }
  assert.deepEqual(turnsTo('7', '1', 4, true), ['7', '9', ' ', '0', '1'])
  assert.deepEqual(turnsTo('8', '9', 3, true), ['8', '7', '8', '9'])
})

test('each leaf falls from the top to the bottom and only the last one bounces', () => {
  const leaves = leavesOf([' ', 'R', 'S'], 100)
  assert.deepEqual(
    leaves.map((l) => `${l.from}${l.to}`),
    [' R', 'RS'],
  )
  for (const l of leaves) {
    assert.equal(tilt(l, l.start), 0)
    assert.equal(tilt(l, restsAt(l)), Math.PI)
  }
  const [first, last] = leaves
  assert.equal(tilt(first, first.start + first.fall + 40), Math.PI)
  const back = tilt(last, last.start + last.fall + 47)
  assert.ok(back < Math.PI && back > Math.PI - 0.5)
})

const HEIGHTS = Array.from({ length: 100 }, (_, i) => (i + 0.5) / 100)

function seen(cell: Cell, t: number): string[] {
  land(cell, t)
  const air = inAir(cell, t).map((l) => ({ from: l.from, to: l.to, up: Math.cos(tilt(l, t)) }))
  const top = air.at(-1)?.to ?? cell.shown
  const bottom = air[0]?.from ?? cell.shown
  return [
    ...HEIGHTS.map((y) => air.find((l) => l.up > y)?.from ?? top),
    ...HEIGHTS.map((y) => air.findLast((l) => -l.up > y)?.to ?? bottom),
  ]
}

test('a new text in the middle of a roll goes on from what the flap shows', () => {
  for (const want of ['P', 'S', ' ']) {
    for (let cut = 0; cut <= 760; cut += 9) {
      const cell: Cell = { shown: ' ', leaves: [] }
      turnCell(cell, 'S', 5, 0, 0)
      let before = seen({ ...cell }, cut)
      turnCell(cell, want, 4, cut, cut)
      assert.deepEqual(seen(cell, cut), before)
      for (let t = cut + 1; cell.leaves.length; t++) {
        const now = seen(cell, t)
        const moved = now.filter((c, i) => c !== before[i]).length
        assert.ok(moved <= 14, `${moved} percent of a half changes at ${t} ms after a cut at ${cut} ms`)
        before = now
      }
      assert.equal(cell.shown, want)
    }
  }
})
