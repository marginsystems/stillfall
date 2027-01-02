import assert from 'node:assert/strict'
import test from 'node:test'
import { CALL, createOffer } from '../src/game/offer.ts'
import { createProgress, readPoints } from '../src/game/progress.ts'
import { createHost } from '../src/net/host.ts'
import type { Seat } from '../src/net/host.ts'
import { rankedRow, readText } from '../src/net/messages.ts'
import { trim, writeOrders } from '../src/net/orders.ts'
import { levelOf, needOf, shareOf, SOLO_MOST, worth } from '../src/sim/ladder.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import type { SimEvent } from '../src/sim/types.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { Climb, wayOf } from '../src/view/hud/climb.ts'

const ground = prepare(yard())

function shelf(text: string | null = null): { store: () => Pick<Storage, 'getItem' | 'setItem'>; kept: () => number } {
  let kept = text
  return {
    store: () => ({ getItem: () => kept, setItem: (_key, value) => void (kept = value) }),
    kept: () => readPoints(kept),
  }
}

test('levels start quickly and take longer and longer', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(needOf), [0, 50, 250, 650, 1250])
  for (let level = 2; level < 400; level++) {
    assert.equal(levelOf(needOf(level)), level)
    assert.equal(levelOf(needOf(level) - 0.01), level - 1)
    assert.ok(needOf(level + 1) - needOf(level) >= needOf(level) - needOf(level - 1))
  }
  assert.equal(levelOf(0), 1)
  assert.equal(shareOf(150), 0.5)
  assert.equal(levelOf(SOLO_MOST), 3)
})

test('only own awards and own hits are worth points', () => {
  const hit = (id: number, by: number): SimEvent => ({
    type: 'hit',
    id,
    by,
    part: 'chest',
    at: [0, 0, 0],
    dir: [0, 0, 1],
    damage: 40,
    killed: false,
  })
  assert.equal(worth(hit(2, 1), 1), 4)
  assert.equal(worth(hit(1, 1), 1), 0)
  assert.equal(worth(hit(1, 2), 1), 0)
  assert.equal(worth({ type: 'score', id: 1, points: 100, label: 'Kill', award: 'kill' }, 1), 100)
  assert.equal(worth({ type: 'score', id: 2, points: 100, label: 'Kill', award: 'kill' }, 1), 0)
})

test('a match against bots counts to the end of level three and no further', () => {
  const { store, kept } = shelf()
  const p = createProgress(store)
  const rises: number[] = []
  p.rose = (level) => void rises.push(level)
  for (let i = 0; i < 200; i++) p.gain(10)
  assert.equal(p.points, SOLO_MOST)
  assert.equal(p.solo, SOLO_MOST)
  assert.deepEqual(rises, [2, 3])
  assert.equal(kept(), SOLO_MOST)
  assert.equal(createProgress(store).level, 3)
  assert.equal(wayOf(p.points, false), 'Level 4 waits in the live match')
  assert.equal(wayOf(p.points, true), '1 point to level 4')
})

test('the word of the server counts, and a guest never falls behind what bots gave', () => {
  const p = createProgress(shelf('{"points":4000}').store)
  const rises: number[] = []
  p.rose = (level) => void rises.push(level)
  assert.equal(p.solo, SOLO_MOST)
  p.greet(0)
  assert.equal(p.points, SOLO_MOST)
  p.greet(5000)
  assert.deepEqual(rises, [], 'a greeting is no level-up')
  p.take(needOf(9))
  assert.deepEqual(rises, [9])
  p.gain(50)
  assert.equal(p.points, needOf(9), 'bots give nothing above level three')
})

test('broken and missing notes in the browser start from zero', () => {
  for (const text of [null, '', '{', '[]', '{"points":"9"}', '{"points":-4}', '{"points":null}', '7'])
    assert.equal(readPoints(text), 0)
  const shut = createProgress(() => {
    throw Error('no storage here')
  })
  shut.gain(60)
  assert.equal(shut.level, 2)
})

test('the host counts for every seat, keeps the count over rounds and tells the level', () => {
  const host = createHost(ground, 5)
  const seats: Seat[] = [host.enter('Ana', 1, () => undefined, { points: 640 }), host.enter('Ben', 2, () => undefined)]
  const flyer = createPilot(3)
  let given = 0
  let seq = 1
  for (let i = 0; i < 60 * 30; i++) {
    const [ana] = seats
    const order = { ...trim(pilot({ ...host.arena, player: ana.actor }, flyer, STEP)) }
    host.obey(ana, writeOrders(seq++, host.arena.tick, [order]))
    if (ana.actor.alive) given += STEP
    for (const e of host.step()) given += worth(e, ana.actor.id)
  }
  const [ana, ben] = seats
  assert.ok(Math.abs(ana.points - 640 - given) < 1, `${ana.points} against ${640 + given}`)
  assert.ok(ben.points > 1 && ben.points < 60)
  const { round } = host.arena
  host.arena.clock = host.arena.rules.length
  const before = ana.points
  for (let i = 0; i < 60 * 10; i++) host.step()
  assert.equal(host.arena.round, round + 1)
  assert.ok(ana.points >= before)
  const row = host.roster().find((e) => e.id === ana.actor.id)
  assert.equal(row?.level, levelOf(ana.points))
  assert.ok(host.roster().every((e) => e.human || e.level === 1))
})

test('whoever stays alive for 25 seconds has level 2, and a second is worth one point from there on', () => {
  const host = createHost(ground, 5)
  const ben = host.enter('Ben', 1, () => undefined)
  const live = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) {
      ben.actor.shield = 1
      host.step()
    }
  }
  live(24)
  assert.equal(levelOf(ben.points), 1)
  live(1.1)
  assert.equal(levelOf(ben.points), 2)
  const then = ben.points
  live(10)
  assert.ok(Math.abs(ben.points - then - 10) < 0.1, `${ben.points - then} points in 10 s`)
})

test('waiting alone in a match without bots earns nothing', () => {
  const host = createHost(ground, 5, undefined, { crowd: 0 })
  const ben = host.enter('Ben', 1, () => undefined)
  for (let i = 0; i < 60 * 30; i++) host.step()
  assert.equal(ben.actor.alive, true)
  assert.equal(ben.points, 0)
  host.enter('Ana', 2, () => undefined)
  for (let i = 0; i < 60; i++) host.step()
  assert.ok(ben.points > 0)
})

test('the host lets nobody come as somebody above their level', () => {
  const host = createHost(ground, 3)
  const ana = host.enter('Ana', 1, () => undefined, { points: 300, look: 'watchman' })
  const ben = host.enter('Ben', 2, () => undefined)
  const lookOf = (id: number): unknown => host.roster().find((e) => e.id === id)?.look
  assert.equal(lookOf(ana.actor.id), 'surveyor')
  ana.points = needOf(5)
  assert.equal(lookOf(ana.actor.id), 'watchman')
  assert.equal(lookOf(ben.actor.id), 'surveyor')
  assert.ok(host.roster().every((e) => e.human || e.look === null))
})

test('points and ranking are read with care', () => {
  assert.deepEqual(readText('{"t":"me","points":412,"guest":true}'), { t: 'me', points: 412, guest: true })
  assert.deepEqual(readText('{"t":"me","points":"x"}'), { t: 'me', points: 0, guest: false })
  assert.deepEqual(readText('{"t":"progress","points":498}'), { t: 'progress', points: 498 })
  assert.deepEqual(readText('{"t":"progress","points":-10}'), { t: 'progress', points: 0 })
  const ana = { place: 1, name: 'Ana', points: 2310, kills: 31, deaths: 12 }
  const text = JSON.stringify({ t: 'ranking', list: [rankedRow(ana), 7, [], null], mine: rankedRow(ana), of: 83 })
  assert.deepEqual(readText(text), { t: 'ranking', list: [ana], mine: ana, of: 83 })
  assert.deepEqual(readText('{"t":"ranking"}'), { t: 'ranking', list: [], mine: null, of: 0 })
})

test('a guest is asked once after a level-up, never an account, and not again at once', () => {
  let now = 0
  const calls: string[] = []
  const account = {
    status: () => Promise.resolve({ signedIn: false, name: null, ask: true }),
    shown: (reason: string) => void calls.push(reason),
    signup: () => {
      calls.push('signup')
      return Promise.resolve({ opened: true })
    },
    onchange: null,
  }
  const offer = createOffer({ account, now: () => now })
  offer.rose()
  offer.died()
  assert.equal(offer.on, false, 'nobody knows yet that this is a guest')
  offer.learn(true)
  offer.died()
  assert.equal(offer.on, true)
  offer.back()
  offer.died()
  assert.equal(offer.on, false, 'not at every death')
  offer.rose()
  now += 60
  offer.died()
  assert.equal(offer.on, false, 'not again so soon')
  now += 120
  offer.died()
  assert.equal(offer.on, true)
  assert.equal(
    offer.take(() => undefined),
    true,
  )
  offer.learn(false)
  offer.rose()
  now += 900
  offer.died()
  assert.equal(offer.on, false)
  assert.deepEqual(calls, ['level-up', 'level-up', 'signup'])
  const outside = createOffer({ account: null, now: () => now })
  outside.learn(true)
  assert.equal(outside.guest, false)
})

test('a first match against bots gives level two within the first minute', () => {
  const w = createWorld(ground, 3)
  deploy(w)
  const flyer = createPilot(3)
  const p = createProgress(shelf().store)
  while (w.clock < 60 && p.level < 2) {
    for (const e of step(w, pilot(w, flyer, STEP))) p.gain(worth(e, w.player.id))
    if (w.player.alive) p.gain(STEP)
  }
  assert.ok(p.level >= 2, `level ${p.level} after ${w.clock.toFixed(0)} s`)
})

test('the offer opens after a full hold, not after a tap, and only while it is there', () => {
  const climb = new Climb()
  const offer = { ...CALL, words: '' }
  const hold = (seconds: number, frames = Math.round(seconds * 60)): number => {
    let opened = 0
    for (let i = 0; i < frames; i++) if (climb.hold(seconds / frames)) opened++
    return opened
  }
  climb.start(900)
  climb.press()
  assert.equal(hold(1), 0, 'nothing was offered')
  climb.offer = offer
  assert.equal(hold(1), 0, 'a key still down from before does not count')
  for (let tap = 0; tap < 8; tap++) {
    climb.press()
    assert.equal(hold(0.45), 0, 'every press starts from nothing')
    climb.release()
    assert.equal(hold(0.05), 0)
  }
  climb.press()
  assert.equal(hold(1), 1, 'once')
  assert.equal(climb.offer, null)
  climb.offer = offer
  climb.press()
  assert.equal(hold(0.6, 3), 1, 'on a slow computer it takes no longer')
})
