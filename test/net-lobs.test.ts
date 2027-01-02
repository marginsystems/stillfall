import assert from 'node:assert/strict'
import test from 'node:test'
import { createWeather } from '../tools/net-rig.ts'
import type { LinkShape, Weather } from '../tools/net-rig.ts'
import { createHost } from '../src/net/host.ts'
import type { Host, Seat } from '../src/net/host.ts'
import { createMirror } from '../src/net/mirror.ts'
import type { Mirror } from '../src/net/mirror.ts'
import { readOrders, trim, writeOrders } from '../src/net/orders.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter } from '../src/sim/arena.ts'
import { eyeOf } from '../src/sim/body.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import { cloudAt } from '../src/sim/smoke.ts'
import type { Controls, Lob, SimEvent } from '../src/sim/types.ts'
import { dist, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const LINES: readonly LinkShape[] = [
  { rtt: 0.03, jitter: 0.004, loss: 0 },
  { rtt: 0.12, jitter: 0.02, loss: 0.02 },
]
const SPOTS: readonly Vec3[] = [
  [-28, 0, 34],
  [-28, 0, 12],
]

interface Guest {
  mirror: Mirror
  seat: Seat
  c: Controls
  seen: SimEvent[]
  lines: number
}

interface Match {
  host: Host
  weather: Weather
  told: SimEvent[]
  join(at: Vec3): Guest
  run(seconds: number, each?: () => void): void
}

function match(shape: LinkShape): Match {
  const weather = createWeather(shape)
  const host = createHost(ground, 5, undefined, { crowd: 0 })
  const guests: Guest[] = []
  const m: Match = {
    host,
    weather,
    told: [],
    join(at) {
      const [up, down] = [weather.pipe(), weather.pipe()]
      const seat = host.enter(`Guest ${guests.length}`, guests.length + 3, (bytes) => down(() => mirror.take(bytes)))
      const mirror = createMirror(
        ground,
        () => weather.now,
        (bytes) => {
          const { lines } = guest
          up(() => lines !== guest.lines || assert.ok(host.obey(seat, bytes)))
        },
      )
      const guest: Guest = { mirror, seat, c: idle(), seen: [], lines: 0 }
      guests.push(guest)
      m.run(1.5)
      seat.actor.pos = [...at]
      seat.actor.shield = 0
      m.run(1)
      return guest
    },
    run(seconds, each) {
      for (let i = 0; i < seconds / STEP; i++) {
        weather.pass()
        m.told.push(...host.step())
        for (const g of guests) g.seen.push(...g.mirror.step({ ...g.c }))
        each?.()
      }
    },
  }
  return m
}

const lobs = (list: readonly SimEvent[], what: string): SimEvent[] =>
  list.filter((e) => e.type === 'lob' && e.what === what)

test('the key of a grenade fits into the orders, and costs nothing while nobody presses it', () => {
  const quiet = [trim(idle(1, 0.2)), trim(idle(1, 0.2))]
  const sent = (['frag', 'flash', 'smoke', null] as const).map((lob) => trim({ ...idle(1, 0.2), lob }))
  const bytes = writeOrders(3, 9, sent)
  assert.equal(writeOrders(3, 9, quiet).length, 11 + 2 * 6)
  assert.deepEqual(
    readOrders(bytes)?.orders.map((o) => o.lob),
    ['frag', 'flash', 'smoke', null],
  )
  assert.equal(readOrders(writeOrders(3, 9, quiet))?.orders[0].lob, undefined)
  const wrong = bytes.slice()
  wrong[wrong.length - 1] = 9
  assert.equal(readOrders(wrong), null)
})

test('the pouch, the grenades in the air and the smoke stand at the end of the picture', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  a.pouch = { frag: 0, second: 2, held: 'smoke', next: 'flash', down: 'smoke', pull: 0.37, swing: -1 }
  a.blind = 1.5
  const at: Vec3 = [-28, 1, 20]
  const lob: Lob = {
    id: 65536 * 3 + 77,
    kind: 'flash',
    owner: a.id,
    side: a.side,
    pos: at,
    prev: at,
    vel: [3, -2, 1.5],
    from: at,
    age: 0.75,
    still: false,
    free: true,
    hung: 0,
  }
  w.lobs = [lob]
  w.clouds = [cloudAt(w.field, 9, at, 4)]
  w.tick = 48
  const got = readSnapshot(writeSnapshot(w, writeScene(w, []), a, 1, []))
  assert.ok(got?.self?.pouch)
  assert.ok(Math.abs(got.self.pouch.pull - 0.37) < 1e-6)
  assert.deepEqual({ ...got.self.pouch, pull: 0.37 }, a.pouch)
  assert.ok(Math.abs(got.self.blind - 1.5) < 0.02)
  const [flying] = got.scene.lobs ?? []
  assert.deepEqual(flying, {
    id: 77,
    kind: 'flash',
    owner: a.id,
    still: false,
    free: true,
    pos: at,
    vel: lob.vel,
    age: 0.75,
  })
  const [cloud] = got.scene.clouds ?? []
  assert.equal(cloud.id, 9)
  assert.ok(dist(cloud.at, w.clouds[0].at) < 0.01 && Math.abs(cloud.age - 4) < 0.05)
  w.tick = 50
  const next = readSnapshot(writeSnapshot(w, writeScene(w, []), a, 1, []))
  assert.equal(next?.scene.lobs?.length, 0)
})

for (const line of LINES)
  test(`a throw flies the same way on both pages and on the server, ${line.rtt * 1000} ms away`, () => {
    const m = match(line)
    const [ana, ben] = SPOTS.map((at) => m.join(at))
    const ways = new Map<string, Map<number, Vec3>>()
    const note = (who: string, list: readonly Lob[]): void => {
      const way = ways.get(who) ?? new Map<number, Vec3>()
      ways.set(who, way)
      assert.ok(list.length <= 1, `${who} sees ${list.length} grenades`)
      for (const t of list) way.set(Math.round(t.age / STEP), [...t.pos])
    }
    for (const g of [ana, ben]) g.seen = []
    m.told = []
    ana.c = { ...idle(0, 0.1), lob: 'frag' }
    let t = 0
    m.run(5.5, () => {
      t += STEP
      if (t > 0.5) ana.c.lob = null
      note('server', m.host.arena.lobs)
      note('ana', ana.mirror.world.lobs)
      note('ben', ben.mirror.world.lobs)
    })
    assert.equal(lobs(m.told, 'throw').length, 1)
    const server = ways.get('server') ?? new Map<number, Vec3>()
    for (const who of ['ana', 'ben']) {
      const seen = ways.get(who) ?? new Map<number, Vec3>()
      const gaps = [...seen].flatMap(([age, pos]) => {
        const real = server.get(age)
        return real ? [dist(real, pos)] : []
      })
      assert.ok(gaps.length > 60, `${who} saw ${gaps.length} steps`)
      assert.ok(Math.max(...gaps) < 0.6, `${who} was ${Math.max(...gaps).toFixed(2)} m off`)
    }
    for (const g of [ana, ben]) {
      assert.equal(lobs(g.seen, 'throw').length, 1)
      assert.equal(lobs(g.seen, 'burst').length, 1)
      assert.ok(lobs(g.seen, 'bounce').length > 0)
      assert.equal(g.seen.filter((e) => e.type === 'explode').length, 1)
    }
    assert.equal(ana.mirror.world.player.pouch?.frag, 0)
    assert.equal(ana.seat.actor.pouch?.frag, 0)
  })

test('a throw stays one grenade, whichever step it falls on', () => {
  for (let phase = 0; phase < 6; phase++) {
    const m = match(LINES[1])
    const ana = m.join(SPOTS[0])
    m.run(phase * STEP)
    ana.seen = []
    ana.c = { ...idle(0, 0.1), lob: 'smoke' }
    m.run(0.3)
    ana.c.lob = null
    let most = 0
    m.run(1.5, () => (most = Math.max(most, ana.mirror.world.lobs.length)))
    assert.equal(most, 1, `${most} grenades in phase ${phase}`)
    assert.equal(lobs(ana.seen, 'throw').length, 1)
  }
})

test('a throw costs no corrections of the own player', () => {
  const m = match(LINES[1])
  const ana = m.join(SPOTS[0])
  const before = ana.mirror.mended
  for (const lob of ['frag', 'smoke', 'flash'] as const) {
    ana.c = { ...idle(0.4, 0.3), forward: 1, lob }
    m.run(0.3)
    ana.c.lob = null
    m.run(0.9)
  }
  assert.ok(ana.mirror.mended - before < 2, `${ana.mirror.mended - before} corrections`)
  assert.equal(lobs(m.told, 'throw').length, 3)
  assert.equal(lobs(ana.seen, 'throw').length, 3)
  assert.equal(ana.mirror.world.player.pouch?.second, 0)
})

test('a grenade the server never threw goes away again', () => {
  const m = match(LINES[0])
  const ana = m.join(SPOTS[0])
  ana.seat.actor.pouch = undefined
  ana.c = { ...idle(0, 0.3), lob: 'frag' }
  let most = 0
  m.run(0.1)
  ana.c.lob = null
  m.run(3, () => (most = Math.max(most, ana.mirror.world.lobs.length)))
  assert.ok(most <= 1)
  assert.equal(lobs(m.told, 'throw').length, 0)
  assert.equal(ana.mirror.world.lobs.length, 0)
  assert.equal(ana.mirror.world.player.pouch, undefined)
})

test('a page that gets a new place asks for no grenade before the server hands some out', () => {
  const m = match(LINES[0])
  const ana = m.join(SPOTS[0])
  const frags = (): number | undefined => ana.mirror.world.player.pouch?.frag
  assert.equal(frags(), 1)
  ana.lines++
  ana.mirror.restart()
  m.host.resume(ana.seat, (bytes) => ana.mirror.take(bytes))
  assert.equal(frags(), undefined)
  m.run(0.5)
  assert.equal(frags(), 1)
})

test('held time hangs a grenade at the same place for everybody', () => {
  const m = match(LINES[1])
  const [ana, ben] = [m.join(SPOTS[0]), m.join([-28, 0, 18])]
  ana.c = { ...idle(0, 0.05), lob: 'frag' }
  m.run(0.4)
  ana.c.lob = null
  m.run(0.35)
  ben.c = { ...idle(Math.PI, 0), slow: true, hold: true }
  let worst = 0
  let hung = 0
  let t = 0
  m.run(1.6, () => {
    t += STEP
    const [real] = m.host.arena.lobs
    if (!real || real.hung < 0.5 || t < 1.3) return
    hung++
    for (const g of [ana, ben]) {
      const [seen] = g.mirror.world.lobs
      assert.ok(seen)
      worst = Math.max(worst, dist(seen.pos, real.pos))
    }
  })
  assert.ok(hung > 12, `it hung for ${hung} steps`)
  assert.ok(worst < 0.35, `${worst.toFixed(2)} m apart`)
})

test('a shot at a hanging grenade sets it off for everybody, and the one who shot is told why', () => {
  const m = match(LINES[0])
  const [ana, ben] = [m.join(SPOTS[0]), m.join([-28, 0, 12])]
  ana.c = { ...idle(0, 0.05), lob: 'frag' }
  m.run(0.4)
  ana.c.lob = null
  m.run(0.35)
  ben.c = { ...idle(Math.PI, 0), slow: true, hold: true, aim: true }
  m.run(1.2)
  for (const g of [ana, ben]) g.seen = []
  m.told = []
  let t = 0
  m.run(1, () => {
    const me = ben.mirror.world.player
    const [seen] = ben.mirror.world.lobs
    t += STEP
    if (!seen) return void (ben.c.fire = false)
    const to = sub(seen.pos, eyeOf(me))
    Object.assign(ben.c, {
      yaw: yawOf(to),
      pitch: pitchOf(to) - me.recoil,
      fire: t > 0.25 && Math.round(t / STEP) % 20 < 10,
    })
  })
  const [burst] = lobs(m.told, 'burst')
  assert.ok(burst?.type === 'lob' && burst.what === 'burst' && burst.shot)
  for (const g of [ana, ben]) {
    const [seen] = lobs(g.seen, 'burst')
    assert.ok(seen?.type === 'lob' && seen.what === 'burst' && seen.shot)
    assert.equal(g.mirror.world.lobs.length, 0)
  }
})

test('a new round clears the grenades and the smoke on every page', () => {
  const m = match(LINES[0])
  const [ana, ben] = SPOTS.map((at) => m.join(at))
  ana.c = { ...idle(0, 0.1), lob: 'smoke' }
  m.run(0.5)
  ana.c.lob = null
  m.run(3)
  for (const g of [ana, ben]) assert.equal(g.mirror.world.clouds.length, 1)
  const { arena } = m.host
  const { round } = arena
  arena.over = true
  arena.overFor = 1e3
  m.run(1)
  assert.equal(arena.round, round + 1)
  for (const g of [ana, ben])
    assert.deepEqual(
      [g.mirror.world.clouds.length, g.mirror.world.lobs.length, g.mirror.world.player.pouch?.second],
      [0, 0, 2],
    )
})

test('a flashbang whitens the page of whoever looks, and smoke is there for somebody who comes late', () => {
  const m = match(LINES[1])
  const ana = m.join(SPOTS[0])
  ana.c = { ...idle(0, 0.1), lob: 'smoke' }
  m.run(0.5)
  ana.c.lob = null
  m.run(1)
  ana.c.lob = 'flash'
  let blind = 0
  let rises = 0
  let last = 0
  m.run(0.5)
  ana.c.lob = null
  m.run(2.5, () => {
    const now = ana.mirror.world.player.blind ?? 0
    if (now > last) rises++
    last = now
    blind = Math.max(blind, now)
  })
  assert.ok(blind > 0.9 && rises === 1, `${blind.toFixed(2)} s blind in ${rises} goes`)
  const late = m.join(SPOTS[1])
  const [real] = m.host.arena.clouds
  const [seen] = late.mirror.world.clouds
  assert.ok(real && seen)
  assert.ok(dist(real.at, seen.at) < 0.02 && Math.abs(real.age - seen.age) < 0.5)
  assert.equal(seen.puffs.length, real.puffs.length)
})
