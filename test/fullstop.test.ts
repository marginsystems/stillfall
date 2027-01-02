import assert from 'node:assert/strict'
import test from 'node:test'
import { createWeather, loadGround } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { readOrders, writeOrders } from '../src/net/orders.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import type { Arena, Order } from '../src/sim/arena.ts'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { callHalt, earn, FALL, keepHalt, LENGTHS, REACTION, RISE, STOPPED_BODY, WARNING } from '../src/sim/fullstop.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { personOf } from '../src/sim/person.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Controls, SimEvent } from '../src/sim/types.ts'
import { dist, norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { frontOf } from '../src/view/fx/wave.ts'
import { FullStop, litMarks } from '../src/view/hud/fullstop.ts'

const ground = prepare(yard())
const LANES: readonly Vec3[] = [
  [-28, 0, 40],
  [-28, 0, 25],
  [20, 0, -40],
]
type Will = (a: Actor) => Partial<Order>

function meet(...names: string[]): { w: Arena; who: Actor[] } {
  const w = createArena(ground, 5)
  const who = names.map((name, i) => {
    const a = enter(w, name, i + 1)
    return Object.assign(a, { pos: [...LANES[i]], prev: [...LANES[i]], vel: [0, 0, 0], shield: 0, draw: 1, cool: 0 })
  })
  w.actors = who
  return { w, who }
}

function play(w: Arena, steps: number, will: Will = () => ({})): SimEvent[] {
  return Array.from({ length: steps }).flatMap(() =>
    stepArena(w, (a) => [{ ...idle(a.yaw, a.pitch), view: w.tick, ...will(a) }]),
  )
}

const aimed = (from: Actor, to: Vec3): { yaw: number; pitch: number } => {
  const d = norm(sub(to, eyeOf(from)))
  return { yaw: yawOf(d), pitch: pitchOf(d) }
}

const only =
  (one: Actor, c: Partial<Order>): Will =>
  (a) =>
    a === one ? c : {}

function pace(w: Arena, a: Actor, steps: number): number {
  const from = [...a.pos] as Vec3
  play(w, steps, only(a, { forward: 1, yaw: 0 }))
  return dist(from, a.pos) / steps
}

function fell(w: Arena, killer: Actor, target: Actor): void {
  Object.assign(target, { pos: [...LANES[1]], prev: [...LANES[1]], alive: true, health: 1, shield: 0, deadFor: 0 })
  for (let i = 0; i < 400 && target.alive; i++) {
    if (i % 20 === 0) Object.assign(killer, { trigger: false, cool: 0, cycle: -1, reload: -1, draw: 1, recoil: 0 })
    killer.guns[0].ammo = 9
    const at = aimed(killer, partAt(target, 'chest'))
    play(w, 1, only(killer, { ...at, aim: true, fire: i % 20 === 0, slot: 0 }))
  }
  assert.equal(target.alive, false)
}

test('five kills in one life earn a stop, ten a longer one, and death takes it away', () => {
  const { w, who } = meet('Ana', 'Ben')
  const [ana, ben] = who
  const earned: number[] = []
  for (let n = 1; n <= 10; n++) {
    fell(w, ana, ben)
    assert.equal(ana.streak, n)
    earned.push(ana.full ?? 0)
  }
  assert.deepEqual(earned, [0, 0, 0, 0, 1, 1, 1, 1, 1, 2])
  ana.alive = false
  play(w, 1)
  assert.equal(ana.full, 0)
})

test('a round that takes two at once cannot skip the fifth kill, and a used stop is not handed out again', () => {
  const { w, who } = meet('Ana', 'Ben', 'Cleo')
  const [ana, ben, cleo] = who
  fell(w, ana, ben)
  const [kill] = w.feed
  ana.streak = 6
  w.events = [ben, cleo].map((v) => ({ type: 'kill', kill: { ...kill, by: ana.id, victim: v.id } }))
  earn(w)
  assert.equal(ana.full, 1)
  assert.equal(callHalt(w, ana), true)
  w.events = []
  earn(w)
  assert.equal(ana.full, 0)
})

test('a stop begins and ends at the announced step, for everybody but its owner', () => {
  for (const [full, length] of [
    [1, LENGTHS[1]],
    [2, LENGTHS[2]],
  ]) {
    const { w, who } = meet('Ana', 'Ben')
    const [ana, ben] = who
    ana.full = full
    play(w, 1, only(ana, { stop: true }))
    const { halt } = w
    assert.ok(halt)
    assert.deepEqual(halt, { by: ana.side, begin: w.tick + WARNING, end: w.tick + WARNING + length })
    const free = (pace(w, ben, 24), pace(w, ben, 10))
    while (w.tick < halt.begin) pace(w, ben, 1)
    const held = (pace(w, ben, 40), pace(w, ben, 60))
    const clock = w.clock
    const own = (pace(w, ana, 24), pace(w, ana, 10))
    assert.ok(Math.abs(held / free - STOPPED_BODY) < 0.02, `${held / free}`)
    assert.ok(Math.abs(own / free - 1) < 0.02, `${own / free}`)
    while (w.tick < halt.end) pace(w, ben, 1)
    assert.ok(w.clock - clock < 0.05, `the clock ran ${w.clock - clock} s`)
    play(w, FALL + 12, only(ben, { forward: 1, yaw: 0 }))
    assert.ok(Math.abs(pace(w, ben, 10) / free - 1) < 0.02)
    play(w, 20)
    assert.equal(w.halt, undefined)
  }
})

test('rounds and thrown things hang in the air and go on afterwards, the rounds of the owner fly', () => {
  const { w, who } = meet('Ana', 'Ben')
  const [ana, ben] = who
  ana.full = 1
  play(w, 1, only(ana, { stop: true }))
  const { halt } = w
  assert.ok(halt)
  play(w, halt.begin + RISE - w.tick)
  play(w, 1, only(ben, { yaw: 0, pitch: 0.3, fire: true, slot: 0 }))
  const round = w.bullets.find((b) => b.side === ben.side)
  assert.ok(round)
  const at = [...round.pos] as Vec3
  play(w, 60)
  assert.ok(dist(at, round.pos) < 4, `${dist(at, round.pos)} m`)
  ana.cool = 0
  play(w, 1, only(ana, { yaw: 0, pitch: 0.3, fire: true, slot: 0 }))
  const own = w.bullets.find((b) => b.side === ana.side)
  assert.ok(own)
  const from = [...own.pos] as Vec3
  play(w, 3)
  assert.ok(dist(from, own.pos) > 10)
  play(w, halt.end + FALL - w.tick)
  const hung = [...round.pos] as Vec3
  play(w, 3)
  assert.ok(dist(hung, round.pos) > 10)
})

test('the clock runs on a quarter of a second after its owner falls, and a stop not begun is called off', () => {
  const { w, who } = meet('Ana', 'Ben')
  const [ana, ben] = who
  ana.full = 2
  play(w, 1, only(ana, { stop: true }))
  play(w, WARNING + 40)
  ana.alive = false
  play(w, 1)
  assert.equal(w.halt?.end, w.tick + REACTION)
  play(w, REACTION + FALL, only(ben, { forward: 1, yaw: 0 }))
  pace(w, ben, 24)
  const free = meet('Ana', 'Ben')
  const walked = (pace(free.w, free.who[1], 24), pace(free.w, free.who[1], 10))
  assert.ok(Math.abs(pace(w, ben, 10) / walked - 1) < 0.02)
  w.halt = undefined
  Object.assign(ana, { alive: true, full: 1 })
  play(w, 1, only(ana, { stop: true }))
  ana.alive = false
  play(w, 1)
  assert.equal(w.halt, undefined)
})

test('whoever holds their own bubble keeps their pace in it', () => {
  const { w, who } = meet('Ana', 'Ben', 'Cleo')
  const [ana, ben, cleo] = who
  ana.full = 1
  play(w, 1, only(ana, { stop: true }))
  play(w, WARNING)
  Object.assign(personOf(w, ben), { slow: 1, slowing: true, charge: 1 })
  const walking: Will = (a) => (a === ana ? {} : { forward: 1, yaw: 0 })
  play(w, 30, walking)
  const [b, c] = [ben, cleo].map((a) => [...a.pos] as Vec3)
  play(w, 30, walking)
  assert.ok(dist(c, cleo.pos) < dist(b, ben.pos) * 0.2, `${dist(c, cleo.pos)} against ${dist(b, ben.pos)}`)
})

test('only one stop runs at a time, and bots call one at most in a round', () => {
  const { w, who } = meet('Ana', 'Ben')
  const [ana, ben] = who
  ana.full = ben.full = 1
  play(w, 1, () => ({ stop: true }))
  assert.equal(w.halt?.by, ana.side)
  assert.equal(ben.full, 1)
  const crowded = createArena(ground, 6)
  const cleo = enter(crowded, 'Cleo', 3)
  const begun = new Set<number>()
  for (let i = 0; i < 1500; i++) {
    for (const a of crowded.actors) if (!a.human) Object.assign(a, { full: 1, shield: 9 })
    Object.assign(cleo, { health: cleo.maxHealth, alive: true })
    play(crowded, 1)
    if (crowded.halt) begun.add(crowded.halt.begin)
  }
  assert.equal(begun.size, 1)
})

interface Guest {
  mirror: Mirror
  actor: Actor
  seen: Extract<SimEvent, { type: 'halt' }>[]
  worst: number
}

test('what a page predicts of a stop equals the steps of the server, also on a bad line', () => {
  const weather = createWeather({ rtt: 0.11, jitter: 0.02, loss: 0.02 })
  const host = createHost(loadGround(), 4)
  const wills: ((i: number) => Partial<Controls>)[] = [
    (i) => ({ stop: i === 300, right: i % 80 < 40 ? 1 : -1 }),
    (i) => ({ forward: 1, yaw: i / 70, fire: i % 40 < 20, reload: i % 200 === 0 }),
  ]
  const guests = wills.map((_, n): Guest => {
    const [up, down] = [weather.pipe(), weather.pipe()]
    const seat = host.enter(`Guest ${n}`, n + 1, (bytes) => down(() => mirror.take(bytes)))
    const mirror = createMirror(
      loadGround(),
      () => weather.now,
      (bytes) => up(() => assert.ok(host.obey(seat, bytes))),
    )
    return { mirror, actor: seat.actor, seen: [], worst: 0 }
  })
  const [ana, ben] = guests
  let before = 0
  for (let i = 0; i < 660; i++) {
    for (const a of host.arena.actors)
      Object.assign(a, a.human ? { health: a.maxHealth } : { alive: false, deadFor: 0 })
    if (i === 100) for (const g of guests) g.mirror.who(host.roster())
    if (i === 200) ana.actor.full = 1
    if (i === 290) before = ben.mirror.mended
    weather.pass()
    host.step()
    guests.forEach((g, n) => {
      const c = { ...idle(), ...wills[n](i) }
      for (const e of g.mirror.step(c)) if (e.type === 'halt') g.seen.push(e)
      g.worst = Math.max(g.worst, g.mirror.world.hush ?? 0)
    })
  }
  assert.equal(ben.mirror.mended, before)
  for (const g of guests) {
    assert.deepEqual(
      g.seen.map((e) => [e.what, e.by, e.own]),
      ['called', 'begun', 'ended'].map((what) => [what, 'Guest 0', g === ana]),
    )
    assert.ok(g.worst > 0.99)
    assert.equal(g.mirror.world.hush, 0)
  }
})

test('a page or a server that knows no stop reads the same bytes as before', () => {
  const { w, who } = meet('Ana', 'Ben')
  const [ana, ben] = who
  ben.pouch = undefined
  const bytes = (): Uint8Array => writeSnapshot(w, writeScene(w, []), ben, 1, [])
  const plain = bytes()
  w.halt = { by: ana.side, begin: w.tick + 20, end: w.tick + 200 }
  ben.full = 2
  keepHalt(w)
  const full = bytes()
  assert.ok(full.length > plain.length && full.length < plain.length + 20)
  assert.deepEqual(full.slice(0, plain.length), plain)
  const read = readSnapshot(new Uint8Array([...plain, 9, 2, 7, 7, ...full.slice(plain.length)]))
  assert.ok(read?.self)
  assert.deepEqual(read.scene.halt, w.halt)
  assert.equal(read.self.full, 2)
  assert.deepEqual(read.self.stall, [20, 200])
  assert.equal(readSnapshot(plain)?.scene.halt, undefined)
  const calm = writeOrders(1, 5, [idle(), idle()])
  const loud = writeOrders(1, 5, [{ ...idle(), stop: true }, idle()])
  assert.equal(calm[10], 2)
  assert.deepEqual(
    readOrders(loud)?.orders.map((o) => o.stop),
    [false, true],
  )
  assert.deepEqual(
    readOrders(calm)?.orders.map((o) => o.stop),
    [false, false],
  )
})

test('the marks fill with the streak and stay full until the stop is used', () => {
  assert.deepEqual(
    [0, 1, 4, 5, 6, 9, 10].map((n) => litMarks(n, n >= 5 ? 1 : 0)),
    [0, 1, 4, 5, 5, 5, 5],
  )
  assert.equal(litMarks(7, 0), 2)
})

test('the first stop anybody earns is explained once', () => {
  const { w, who } = meet('Ana')
  w.player = who[0]
  const screen = new FullStop()
  assert.equal(screen.lesson(w, 'T'), null)
  who[0].full = 1
  assert.match(screen.lesson(w, 'G') ?? '', /Press G .* 3 seconds/)
  assert.equal(screen.lesson(w, 'G'), null)
  screen.reset()
  assert.equal(screen.lesson(w, 'G'), null)
})

test('the wave leaves the owner, comes back to them, and never pops in or out', () => {
  for (const back of [false, true]) {
    let last = frontOf(0, back)
    assert.equal(last.force, 0)
    assert.equal(last.reach === 0, !back)
    for (let t = 1 / 60; t < 1.3; t += 1 / 60) {
      const next = frontOf(t, back)
      assert.ok(back ? next.reach <= last.reach : next.reach >= last.reach)
      assert.ok(Math.abs(next.force - last.force) < 0.5, `${next.force - last.force} at ${t}`)
      last = next
    }
    assert.equal(last.force, 0)
  }
})
