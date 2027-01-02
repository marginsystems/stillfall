import assert from 'node:assert/strict'
import test from 'node:test'
import { createVisitor, createWeather, loadGround, playOnline } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import { createTimeline } from '../src/net/timeline.ts'
import { PLAIN } from '../src/sim/fittings.ts'
import { personOf } from '../src/sim/person.ts'
import { idle } from '../src/sim/player.ts'
import { dist } from '../src/sim/vec.ts'
import { STEP } from '../src/sim/world.ts'
import { secondsLeft } from '../src/view/hud/race.ts'

const share = (list: readonly number[], q: number): number =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length * q)] ?? 0

for (const [name, shape] of [
  ['close by', { rtt: 0.03, jitter: 0.004, loss: 0 }],
  ['80 ms away with 2 percent loss', { rtt: 0.08, jitter: 0.012, loss: 0.02 }],
  ['150 ms away with 2 percent loss', { rtt: 0.15, jitter: 0.02, loss: 0.02 }],
] as const)
  test(`the match plays smoothly ${name}`, () => {
    const seconds = 40
    const { visitors } = playOnline(shape, 3, seconds)
    for (const v of visitors) {
      const { stats } = personOf(v.mirror.world, v.seat.actor)
      assert.ok(v.mirror.ready)
      assert.ok(stats.shots > 4, `${stats.shots} shots`)
      const own = v.mirror.mended - v.held
      assert.ok((own / seconds) * 60 < 20, `${own} corrections, ${v.held} more in slow time`)
      assert.ok(share(v.slips, 0.99) < 0.12, `${share(v.slips, 0.99)} m off`)
      assert.ok(share(v.drags, 0.99) < 0.5, `${share(v.drags, 0.99)} m off in slow time`)
      assert.ok(v.slips.length > v.drags.length)
      assert.ok(v.down / seconds < 20_000 && v.up / seconds < 1500, `${v.down} down, ${v.up} up`)
    }
    const mended = visitors.reduce((n, v) => n + v.mirror.mended, 0) / visitors.length
    assert.ok((mended / seconds) * 60 < 20, `${mended} corrections on average`)
    const marks = visitors.reduce((n, v) => n + v.marks, 0)
    assert.ok(marks > 5, `${marks} hits seen`)
  })

test('what a player sees of the others is where the server had them a moment ago', () => {
  const weather = createWeather({ rtt: 0.08, jitter: 0.01, loss: 0 })
  const host = createHost(loadGround(), 4)
  const v = createVisitor(host, weather, 3)
  const past = new Map<number, Map<number, readonly [number, number, number]>>()
  let worst = 0
  for (let i = 0; i < 900; i++) {
    weather.pass()
    host.step()
    past.set(
      host.arena.tick,
      new Map(host.arena.actors.filter((a) => a.alive).map((a) => [a.side, [...a.pos] as [number, number, number]])),
    )
    v.step()
    if (i < 200) continue
    for (const a of v.mirror.world.actors) {
      if (a === v.mirror.world.player || !a.alive) continue
      const gaps = [...past.values()].slice(-30).flatMap((at) => {
        const p = at.get(a.side)
        return p ? [dist([...p], a.pos)] : []
      })
      if (gaps.length > 25) worst = Math.max(worst, Math.min(...gaps))
    }
  }
  assert.ok(worst < 0.15, `${worst} m`)
})

test('every death in the match is seen to happen, also between others', () => {
  const weather = createWeather({ rtt: 0.08, jitter: 0.01, loss: 0.01 })
  const host = createHost(loadGround(), 4)
  const v = createVisitor(host, weather, 3)
  const up = new Set<number>()
  let fell = 0
  const gone: number[] = []
  for (let i = 0; i < 60 * 60; i++) {
    weather.pass()
    host.step()
    v.step()
    const { actors, player } = v.mirror.world
    const falls = new Set(v.events.flatMap((e) => (e.type === 'death' ? [e.id] : [])))
    for (const a of actors) {
      if (a === player) continue
      if (a.alive) up.add(a.id)
      else if (up.delete(a.id)) {
        if (falls.has(a.id)) fell++
        else gone.push(a.id)
      }
    }
  }
  assert.ok(fell > 10, `${fell} falls`)
  assert.deepEqual(gone, [])
})

test('a match takes twelve people and then says that it is full', () => {
  const host = createHost(loadGround(), 4)
  for (let i = 0; i < 12; i++) {
    assert.equal(host.full, false)
    host.enter(`Guest ${i}`, i, () => undefined)
  }
  assert.equal(host.full, true)
  for (let i = 0; i < 120; i++) host.step()
  assert.equal(host.roster().filter((e) => e.human).length, 12)
})

test('a page plays on alone in a match without bots until somebody comes', () => {
  const weather = createWeather({ rtt: 0.06, jitter: 0.005, loss: 0 })
  const host = createHost(loadGround(), 4, undefined, { crowd: 0 })
  const ana = createVisitor(host, weather, 3)
  const play = (steps: number, visitors: readonly { step(): void }[]): void => {
    for (let i = 0; i < steps; i++) {
      weather.pass()
      host.step()
      for (const v of visitors) v.step()
    }
  }
  play(300, [ana])
  assert.equal(ana.mirror.ready, true)
  assert.equal(ana.mirror.world.player.alive, true)
  assert.deepEqual([ana.mirror.world.actors.length, ana.mirror.world.clock], [1, 0])
  const ben = createVisitor(host, weather, 5)
  play(300, [ana, ben])
  assert.equal(ana.mirror.world.actors.length, 2)
  assert.ok(ana.mirror.world.clock > 3)
})

test('somebody who moves to a younger match on the same line plays on at once', () => {
  const ground = loadGround()
  const weather = createWeather({ rtt: 0.12, jitter: 0.01, loss: 0 })
  const [up, down] = [weather.pipe(), weather.pipe()]
  const [old, young] = [createHost(ground, 4), createHost(ground, 9)]
  for (let i = 0; i < 2000; i++) old.step()
  const send = (bytes: Uint8Array): void => down(() => mirror.take(bytes))
  let at = { host: old, seat: old.enter('Ana', 1, send) }
  let refused = 0
  const mirror = createMirror(
    ground,
    () => weather.now,
    (bytes) => up(() => void (at.host.obey(at.seat, bytes) || refused++)),
  )
  const play = (steps: number): void => {
    for (let i = 0; i < steps; i++) {
      weather.pass()
      for (const host of [old, young]) host.step()
      mirror.step({ ...idle(mirror.world.player.yaw), forward: 1 })
    }
  }
  play(120)
  assert.equal(mirror.ready, true)
  const bots = new Set(mirror.world.actors)
  mirror.ask()
  assert.equal(mirror.ready, false)
  up(() => {
    old.leave(at.seat)
    at = { host: young, seat: young.enter('Ana', 1, send) }
    down(() => mirror.move())
    down(() => mirror.wear(PLAIN))
  })
  play(24)
  assert.equal(mirror.ready, true, 'the new match stands after one round trip')
  play(120)
  const { world } = mirror
  assert.equal(refused, 0, 'no order reached the wrong match')
  assert.equal(world.player.id, at.seat.actor.id)
  assert.ok(dist(world.player.pos, at.seat.actor.pos) < 1.5)
  assert.ok(Math.abs(world.clock - young.arena.clock) < 0.5)
  assert.equal(world.actors.length, young.arena.actors.length)
  assert.ok(
    world.actors.every((a) => a === world.player || !bots.has(a)),
    'nobody came along from the old match',
  )
})

test('a lost connection picks the same person up again', () => {
  const weather = createWeather({ rtt: 0.06, jitter: 0.005, loss: 0 })
  const host = createHost(loadGround(), 4)
  const before = createVisitor(host, weather, 3)
  const play = (steps: number, each: () => void): void => {
    for (let i = 0; i < steps; i++) {
      weather.pass()
      host.step()
      each()
    }
  }
  play(600, () => before.step())
  before.seat.actor.kills = 7
  before.cut = true
  host.resume(before.seat, null)
  host.rest(before.seat, true)
  for (let i = 0; i < 20 && before.seat.actor.alive; i++) play(60, () => undefined)
  assert.equal(before.seat.actor.alive, false)
  host.rest(before.seat, false)
  const again = createVisitor(host, weather, 3, before.seat)
  play(40, () => void again.mirror.step(idle()))
  assert.equal(again.mirror.world.player.kills, 7)
  assert.equal(again.mirror.world.player.alive, true)
  play(600, () => again.step())
  assert.ok(personOf(host.arena, before.seat.actor).stats.shots > 0)
  again.mirror.restart()
  assert.equal(again.mirror.ready, false)
  host.resume(before.seat, (bytes) => again.mirror.take(bytes))
  again.cut = true
  play(4, () => void again.mirror.step(idle()))
  assert.equal(again.mirror.ready, true)
})

test('the picture of the others runs behind by as little as the line allows', () => {
  let now = 0
  const calm = createTimeline(() => now)
  const rough = createTimeline(() => now)
  let worst = 0
  let last = NaN
  for (let i = 0; i < 900; i++) {
    now = i / 60
    if (i % 2 === 0) {
      calm.heard(1000 + i)
      if (i % 14 !== 0) rough.heard(1000 + i - (i % 10 === 0 ? 6 : 0))
    }
    const at = calm.step()
    if (i > 120) worst = Math.max(worst, Math.abs(at - last - 1))
    last = at
    rough.step()
  }
  assert.ok(calm.delay < 4.5, `${calm.delay} steps`)
  assert.ok(rough.delay > calm.delay + 1, `${rough.delay} steps`)
  assert.ok(worst < 0.1, `${worst}`)
})

test('a round that ran out of time leaves the clock of the page at zero', () => {
  const weather = createWeather({ rtt: 0.1, jitter: 0.02, loss: 0 })
  const host = createHost(loadGround(), 5)
  const visitor = createVisitor(host, weather, 3)
  host.arena.clock = host.arena.rules.length - 1.5
  for (let i = 0; i < 3 / STEP; i++) {
    weather.pass()
    host.step()
    visitor.step()
  }
  const w = visitor.mirror.world
  assert.ok(w.over)
  assert.ok(w.clock < w.rules.length, 'the last picture of the running round is a little older than its end')
  assert.equal(secondsLeft(w), 0)
})
