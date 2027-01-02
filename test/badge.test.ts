import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AWARDS } from '../src/sim/awards.ts'
import { EMBLEMS } from '../src/view/badge/emblems.ts'
import { badgeTarget } from '../src/view/badge/index.ts'
import { HOLD, Movement, PRESS, SEATS } from '../src/view/badge/motion.ts'
import { helmet, plainSkull } from '../src/view/badge/skull.ts'

const run = (m: Movement, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 120) m.step(1 / 120)
}

test('a badge locks flat, seats its ruby and leaves by itself', () => {
  const m = new Movement()
  assert.equal(m.live, false)
  m.strike(1, 2)
  assert.ok(Math.abs(m.turn.x) > 1.5)
  run(m, 0.15)
  assert.ok(Math.abs(m.turn.x) < 0.35, `still turned by ${m.turn.x}`)
  assert.equal(m.seat(0), 0)
  run(m, PRESS)
  assert.equal(m.seat(0), 1)
  assert.equal(m.seat(1), 0)
  run(m, HOLD)
  assert.equal(m.live, false)
})

test('the hand moves two hours for each kill and stands at twelve after six', () => {
  for (let n = 1; n <= SEATS; n++) {
    const m = new Movement()
    m.strike(n, 0)
    run(m, 1.6)
    assert.ok(Math.abs(m.hand.x - (n / 6) * Math.PI * 2) < 0.02, `${n} kills: ${m.hand.x}`)
  }
})

test('a kill while the badge is up turns it on instead of starting over', () => {
  const m = new Movement()
  m.strike(2, 2)
  run(m, 0.8)
  const before = { turn: m.turn.x, size: m.size.x, hand: m.hand.x }
  m.strike(3, 2)
  m.step(1 / 120)
  assert.ok(Math.abs(m.turn.x - before.turn) < 0.1)
  assert.ok(Math.abs(m.size.x - before.size) < 0.06)
  assert.ok(Math.abs(m.hand.x - before.hand) < 0.1)
  assert.equal(m.seat(1), 1)
})

test('the first badge after a reset moves like the first badge of all', () => {
  const used = new Movement()
  used.strike(2, 2)
  run(used, 0.3)
  used.reset()
  const fresh = new Movement()
  for (const m of [used, fresh]) {
    m.strike(1, 2)
    run(m, 0.2)
  }
  assert.equal(used.ring.x, fresh.ring.x)
  assert.equal(used.ring.v, fresh.ring.v)
})

test('a new chain after a long one does not inherit its spinning hands', () => {
  const first = new Movement()
  const later = new Movement()
  for (let chain = 1; chain <= SEATS + 2; chain++) {
    later.strike(chain, 2)
    run(later, 0.9)
  }
  run(later, 5)
  for (const m of [first, later]) m.strike(1, 2)
  for (let i = 0; i < 12; i++) {
    for (const m of [first, later]) run(m, 0.1)
    assert.ok(Math.abs(first.hand.x - later.hand.x) < 1e-9, `${later.hand.x} instead of ${first.hand.x}`)
  }
})

test('a third kill in the middle of a flip carries on from the angle on screen', () => {
  for (const wait of [0.02, 0.05, 0.09, 0.14, 0.3]) {
    const m = new Movement()
    m.strike(1, 2)
    run(m, 0.7)
    m.strike(2, 2)
    run(m, wait)
    const before = m.flip
    m.strike(3, 2)
    assert.ok(Math.abs(m.flip - before) < 1e-9, `after ${wait} s the medal jumped from ${before} to ${m.flip}`)
    run(m, 0.9)
    assert.ok(m.turned && Math.abs(m.flip) < 0.05)
  }
})

test('every emblem belongs to an award', () => {
  for (const id of EMBLEMS) assert.ok(id in AWARDS, id)
  assert.equal(new Set(EMBLEMS).size, EMBLEMS.length)
})

test('the struck reliefs are closed in front and carry unit normals', () => {
  for (const g of [plainSkull(), helmet()]) {
    const at = g.getAttribute('position')
    const normal = g.getAttribute('normal')
    assert.ok(at.count > 9000 && at.count < 60000, `${at.count} points`)
    for (let i = 0; i < at.count; i += 97) {
      assert.ok(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i)))
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3)
    }
  }
})

test('badge target keeps 4x MSAA depth testing without depth resolve or stencil buffer', () => {
  const target = badgeTarget()
  assert.equal(target.samples, 4)
  assert.equal(target.depthBuffer, true)
  assert.equal(target.stencilBuffer, false)
  assert.equal(target.resolveDepthBuffer, false)
})
