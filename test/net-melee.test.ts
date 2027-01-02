import assert from 'node:assert/strict'
import test from 'node:test'
import { orders } from '../src/game/carry.ts'
import { createHost } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { ARMS, isNews } from '../src/net/news.ts'
import type { Fresh } from '../src/net/news.ts'
import { readOrders, trim, writeOrders } from '../src/net/orders.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import type { Arena } from '../src/sim/arena.ts'
import { gunOf } from '../src/sim/body.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { BLOWS, swing } from '../src/sim/melee.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, SimEvent } from '../src/sim/types.ts'
import { dist } from '../src/sim/vec.ts'
import { prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const OPEN: Vec3 = [-9, 0, 45]
const before = (gap: number): Vec3 => [OPEN[0], OPEN[1], OPEN[2] - gap]
const told = (w: Arena, events: readonly SimEvent[]): Fresh[] =>
  events.filter(isNews).map((event) => ({ tick: w.tick, event }))

function pair(): { w: Arena; a: Actor; v: Actor } {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const v = enter(w, 'Bo', 11)
  for (const o of w.actors) if (o !== a && o !== v) o.pos = [40, 0, 40]
  for (const o of [a, v]) o.shield = 0
  Object.assign(a, { pos: before(0), yaw: 0, pitch: 0 })
  Object.assign(v, { pos: before(1.3), yaw: Math.PI })
  return { w, a, v }
}

test('the strike and the sixth slot fit into the orders a page sends', () => {
  const sent = [
    trim({ ...idle(), melee: true }),
    trim({ ...idle(), slot: 5 }),
    trim({ ...idle(), forward: 1, right: 1, swap: 1, slot: 5 }),
    trim({ ...idle(), forward: 1, right: 1, swap: 1, melee: true }),
  ]
  const got = readOrders(writeOrders(1, 5, sent))
  assert.ok(got)
  got.orders.forEach((o, i) => {
    const { view, ...rest } = o
    assert.deepEqual(rest, sent[i])
    assert.equal(view, 5 + i)
  })
})

test('a strike wins over a change of weapon pressed in the same step, on the page and on the server', () => {
  const both = trim({ ...idle(), melee: true, slot: 2 })
  assert.equal(both.slot, -1)
  assert.deepEqual(readOrders(writeOrders(1, 5, [both]))?.orders[0].melee, true)
})

test('a kill with the blade arrives with its strike, its cut and the way it was done', () => {
  const { w, a, v } = pair()
  v.yaw = 0
  const news: Fresh[] = []
  for (let i = 0; i < 20; i++)
    news.push(
      ...told(
        w,
        stepArena(w, (o) => (o === a ? [{ ...idle(), melee: i === 0, view: w.tick }] : [])),
      ),
    )
  assert.equal(v.alive, false)
  const got = readSnapshot(writeSnapshot(w, writeScene(w, news), a, 1, []))
  assert.ok(got)
  const events = got.scene.news.map((n) => n.event)
  const strike = events.find((e) => e.type === 'strike')
  assert.ok(strike?.type === 'strike' && strike.id === a.id && strike.blow === 'quick')
  const cut = events.find((e) => e.type === 'cut')
  assert.ok(cut?.type === 'cut' && cut.surface === 'flesh')
  const hit = events.find((e) => e.type === 'hit')
  assert.ok(hit?.type === 'hit' && hit.blade && hit.killed)
  const kill = events.find((e) => e.type === 'kill')
  assert.ok(kill?.type === 'kill' && kill.kill.cause === 'knife' && kill.kill.behind)
})

test('others see the blade move, and the own strike comes back with the own state', () => {
  const { w, a, v } = pair()
  swing(w, a, 'stab')
  a.strike = 0.4
  a.queued = 'slash'
  a.slot = a.guns.findIndex((g) => g.id === 'knife')
  const got = readSnapshot(writeSnapshot(w, writeScene(w, []), a, 1, []))
  assert.ok(got?.self)
  assert.ok(Math.abs(got.self.strike - 0.4) < 1e-6)
  assert.equal(got.self.blow, 'stab')
  assert.equal(got.self.queued, 'slash')
  const seen = got.scene.fighters.find((f) => f.id === a.id)
  assert.ok(seen)
  assert.equal(seen.weapon, 'knife')
  assert.equal(seen.blow, 'stab')
  assert.ok(Math.abs(seen.strike - 0.4) < BLOWS.stab.time / 31)
  assert.equal(got.scene.fighters.find((f) => f.id === v.id)?.strike, -1)
})

test('the blade is the last weapon of the list, so older pages keep their slots', () => {
  const { a } = pair()
  assert.equal(a.guns.at(-1)?.id, 'knife')
  assert.equal(ARMS[6], 'knife')
  for (let slot = 0; slot < 5; slot++) {
    a.slot = slot
    assert.notEqual(gunOf(a).id, 'knife')
  }
})

test('the wheel reaches the knife, but never on a page from before it', () => {
  const { w, a } = pair()
  const old = new Set<number>()
  for (let i = 0; i < 12; i++) {
    stepArena(w, (o) => (o === a ? [{ ...idle(), swap: i < 6 ? 1 : -1, view: w.tick }] : []))
    old.add(a.slot)
  }
  assert.deepEqual([...old].sort(), [0, 1, 2, 3, 4])
  for (const swap of [1, -1]) {
    const wheel = { read: () => ({ ...idle(), swap }), lower: () => undefined, rise: () => undefined }
    const taken = new Set<number>()
    for (let i = 0; i < 6; i++) {
      const c = orders(wheel, a)
      assert.equal(c.swap, 0)
      stepArena(w, (o) => (o === a ? [{ ...c, view: w.tick }] : []))
      taken.add(a.slot)
    }
    assert.deepEqual([...taken].sort(), [0, 1, 2, 3, 4, 5])
  }
})

test('the page shows its own strike at once and the wound when the server tells it', () => {
  const host = createHost(ground, 4)
  const queue: Uint8Array[] = []
  const seat = host.enter('Ana', 9, (bytes) => void queue.push(bytes))
  const victim = enter(host.arena, 'Bo', 11)
  let now = 0
  const mirror = createMirror(
    ground,
    () => now,
    (bytes) => void host.obey(seat, bytes),
  )
  const seen: SimEvent[] = []
  const hold = (): void => {
    for (const o of host.arena.actors) if (o !== seat.actor && o !== victim) o.pos = [40, 0, 40]
    for (const o of [seat.actor, victim]) o.shield = 0
    if (victim.alive) Object.assign(victim, { pos: before(1.4), vel: [0, 0, 0], yaw: Math.PI, health: 100 })
  }
  Object.assign(seat.actor, { pos: before(0), yaw: 0, pitch: 0 })
  const play = (steps: number, melee = false): void => {
    for (let i = 0; i < steps; i++) {
      now += 1 / 60
      hold()
      host.step()
      for (const bytes of queue.splice(0)) mirror.take(bytes)
      seen.push(...mirror.step({ ...idle(), melee: melee && i === 0 }))
    }
  }
  play(40)
  assert.ok(mirror.ready)
  seen.length = 0
  play(1, true)
  const own = mirror.world.player.id
  assert.ok(seen.some((e) => e.type === 'strike' && e.id === own))
  play(40)
  assert.equal(seen.filter((e) => e.type === 'strike' && e.id === own).length, 1)
  assert.equal(seen.filter((e) => e.type === 'cut' && e.surface === 'flesh').length, 1)
  assert.ok(seen.some((e) => e.type === 'hit' && e.by === own))
  assert.ok(!seen.some((e) => e.type === 'impact' && dist(e.at, OPEN) < 8))
})
