import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTrim, reined } from '../src/game/trim.ts'

type Trim = ReturnType<typeof createTrim>

const play = (trim: Trim, seconds: number, cost: (share: number) => number, floor = 0.38): number => {
  let changes = 0
  for (let t = 0; t < seconds;) {
    const frame = Math.max(1 / 60, cost(trim.share))
    if (trim.step(frame, floor)) changes++
    assert.ok(trim.share <= 1 && trim.share >= floor, `share ${trim.share}`)
    t += frame
  }
  return changes
}

test('a fast computer keeps the full resolution, stutters included', () => {
  const trim = createTrim()
  for (let i = 0; i < 40; i++) {
    assert.equal(
      play(trim, 3, () => 0.014),
      0,
    )
    assert.equal(
      play(trim, 0.2, () => 0.09),
      0,
    )
  }
  assert.equal(trim.share, 1)
})

test('a weak graphics chip gets from 11 to more than 40 frames a second in a few seconds', () => {
  const weak = (share: number): number => 0.012 + 0.081 * share * share
  const trim = createTrim()
  play(trim, 7, weak)
  assert.ok(weak(trim.share) < 1 / 40, `${1 / weak(trim.share)} frames a second at ${trim.share}`)
  assert.ok(play(trim, 180, weak) < 8)
  assert.ok(weak(trim.share) < 1 / 40)
})

test('a computer at three frames a second is helped too', () => {
  const old = (share: number): number => 0.03 + 0.3 * share * share
  const trim = createTrim()
  play(trim, 20, old)
  assert.equal(trim.share, 0.38)
  assert.ok(trim.spent)
})

test('a computer just below the goal loses little', () => {
  const close = (share: number): number => 0.006 + 0.02 * share * share
  const trim = createTrim()
  play(trim, 30, close)
  assert.ok(trim.share > 0.75 && close(trim.share) < 1 / 45, `${trim.share}`)
})

test('the full resolution comes back when the pixels are not the reason', () => {
  const trim = createTrim()
  play(trim, 6, () => 1 / 30)
  assert.equal(trim.share, 1)
  assert.ok(trim.spent)
  assert.equal(
    play(trim, 18, () => 1 / 30),
    0,
  )
  play(trim, 10, () => 1 / 30)
  assert.equal(trim.share, 1)
  assert.equal(
    play(trim, 300, () => 1 / 30),
    0,
  )
})

test('slow first seconds do not end the search on a weak computer', () => {
  const weak = (share: number): number => 0.012 + 0.081 * share * share
  const trim = createTrim()
  play(trim, 6, () => 0.12)
  assert.equal(trim.share, 1)
  play(trim, 30, weak)
  assert.ok(weak(trim.share) < 1 / 40, `${1 / weak(trim.share)} frames a second at ${trim.share}`)
})

test('long stalls and a hidden tab do not count', () => {
  const trim = createTrim()
  for (let i = 0; i < 60; i++) {
    const stall = [0.9, 0.4, 0.4, 30][i % 4]
    assert.equal(trim.step(stall, 0.38), false)
    assert.equal(
      play(trim, 0.35, () => 0.014),
      0,
    )
  }
  assert.equal(trim.share, 1)
})

test('a short slow spell is undone', () => {
  const trim = createTrim()
  play(trim, 3, () => 0.03)
  assert.ok(trim.share < 1)
  play(trim, 40, () => 0.012)
  assert.equal(trim.share, 1)
})

test('a small window keeps its resolution and only tries the lower quality', () => {
  const trim = createTrim()
  assert.equal(
    play(trim, 10, () => 0.05, 1),
    2,
  )
  assert.equal(trim.ease, 0)
  assert.ok(trim.spent)
  play(trim, 24, () => 0.01, 1)
  assert.ok(!trim.spent)
})

test('Safari holds the rate down until the first click, so nothing is judged before it', () => {
  const safari = { GestureEvent: Event }
  assert.equal(reined(safari, { userActivation: { hasBeenActive: false } }), true)
  assert.equal(reined(safari, { userActivation: { hasBeenActive: true } }), false)
  assert.equal(reined(safari, {}), false)
  assert.equal(reined({}, { userActivation: { hasBeenActive: false } }), false)
})

test('the quality goes down with the resolution and comes back with it', () => {
  let load = 1
  const trim = createTrim()
  const cost = (share: number): number => load * (0.004 + 0.03 * share * share * (1 - trim.ease * 0.2))
  play(trim, 8, cost)
  assert.ok(trim.ease > 0 && trim.ease < 2, `ease ${trim.ease}`)
  load = 0.3
  play(trim, 90, cost)
  assert.equal(trim.share, 1)
  assert.equal(trim.ease, 0)
})

test('the lowest quality comes only after the lowest resolution', () => {
  const trim = createTrim()
  for (let t = 0; t < 20; t += 0.1) {
    trim.step(0.1, 0.5)
    if (trim.ease === 2) assert.ok(trim.share <= 0.5)
  }
  assert.equal(trim.ease, 0)
})
