import assert from 'node:assert/strict'
import test from 'node:test'
import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import { FIRST_LOOK } from '../src/sim/cast.ts'
import type { WeaponId } from '../src/sim/kinds.ts'
import { idle } from '../src/sim/player.ts'
import type { Controls, SimEvent } from '../src/sim/types.ts'
import { dist } from '../src/sim/vec.ts'
import { prepare } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { createCode, FILLS, hello, isCode, PROTOCOL, readText, rowOf } from '../src/net/messages.ts'
import type { Friends } from '../src/net/messages.ts'
import { createMirror } from '../src/net/mirror.ts'
import { isNews } from '../src/net/news.ts'
import type { Fresh } from '../src/net/news.ts'
import { MOST_ORDERS, readOrders, trim, writeOrders } from '../src/net/orders.ts'
import { createQueue } from '../src/net/queue.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createReader, createWriter } from '../src/net/wire.ts'

const ground = prepare(yard())
const pressed: Controls = { ...idle(1.234, -0.4), forward: 1, right: -1, fire: true, slow: true, slot: 4, swap: -1 }

test('numbers, places and directions survive the trip', () => {
  const out = createWriter(1)
  out.u32(4_000_000_000)
  out.f32(0.5)
  out.place([-28.125, 3.5, 40.25])
  out.way([0.6, -0.8, 0])
  const r = createReader(out.done())
  assert.equal(r.u32(), 4_000_000_000)
  assert.equal(r.f32(), 0.5)
  assert.deepEqual(r.place(), [-28.125, 3.5, 40.25])
  assert.ok(dist(r.way(), [0.6, -0.8, 0]) < 1e-3)
  assert.equal(r.left, 0)
  assert.throws(() => r.u8())
})

test('orders arrive exactly as the game predicted them', () => {
  const sent = [trim(pressed), trim({ ...idle(-3.1, 1.2), crouch: true })]
  const got = readOrders(writeOrders(7, 120.5, sent))
  assert.ok(got)
  assert.equal(got.first, 7)
  got.orders.forEach((o, i) => {
    const { view, ...rest } = o
    assert.deepEqual(rest, sent[i])
    assert.equal(view, 120.5 + i)
  })
})

test('nonsense is refused, never obeyed and never a crash', () => {
  const good = writeOrders(1, 5, [trim(pressed)])
  assert.equal(readOrders(good.slice(0, -1)), null)
  assert.equal(readOrders(new Uint8Array([...good, 0])), null)
  const many = Array.from({ length: MOST_ORDERS + 1 }, () => trim(pressed))
  assert.equal(readOrders(writeOrders(1, 5, many)), null)
  let state = 3
  const roll = (): number => (state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff) >> 16
  for (let i = 0; i < 4000; i++) {
    const bytes = Uint8Array.from({ length: roll() % 300 }, () => roll() & 255)
    bytes[0] = 1 + (i % 2)
    const batch = readOrders(bytes)
    for (const o of batch?.orders ?? []) assert.ok(Math.abs(o.forward) <= 1 && o.slot <= 5 && Math.abs(o.pitch) < 1.6)
    readSnapshot(bytes)
    readText(String.fromCharCode(...bytes))
  }
})

test('a flood of orders buys no extra time', () => {
  const queue = createQueue()
  let seq = 1
  let taken = 0
  for (let tick = 0; tick < 600; tick++) {
    for (let i = 0; i < 4; i++) {
      const batch = readOrders(
        writeOrders(
          seq,
          tick,
          Array.from({ length: 8 }, () => trim(pressed)),
        ),
      )
      assert.ok(batch && queue.push(batch))
      seq += 8
    }
    taken += queue.take().length
  }
  assert.ok(taken <= 600 + 15, `${taken} orders in 600 steps`)
  assert.ok(queue.waiting <= 30)
  assert.equal(queue.push({ first: seq + 5, orders: [{ ...idle(), view: 0 }] }), false)
})

test('a snapshot carries the match, its events and the own state', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const news: Fresh[] = []
  const kinds = new Set<SimEvent['type']>()
  for (let i = 0; i < 1500; i++)
    for (const event of stepArena(w, () => [{ ...idle(i / 50), forward: 1, fire: i % 15 === 0, slot: 3, view: i }]))
      if (isNews(event)) {
        if (news.length < 40) news.push({ tick: w.tick, event })
        kinds.add(event.type)
      }
  for (const kind of ['shot', 'hit', 'throw', 'clank', 'kill', 'death'] as const) assert.ok(kinds.has(kind), kind)
  w.panes[1] = 1
  const got = readSnapshot(writeSnapshot(w, writeScene(w, news), a, 77, []))
  assert.ok(got?.self)
  assert.equal(got.self.ack, 77)
  assert.equal(got.self.id, a.id)
  assert.ok(dist(got.self.pos, a.pos) < 1e-4)
  assert.deepEqual(got.self.guns, a.guns)
  assert.equal(got.scene.fighters.length, w.actors.length)
  assert.deepEqual(
    got.scene.panes,
    w.panes.map((p) => p === 0),
  )
  assert.deepEqual(
    got.scene.news.map((n) => n.event.type),
    news.map((n) => n.event.type),
  )
  for (const f of got.scene.fighters) {
    const own = w.actors.find((o) => o.id === f.id)
    assert.ok(own)
    assert.equal(f.alive, own.alive)
    if (f.alive) assert.ok(dist(f.pos, own.pos) < 0.01)
  }
})

test('a snapshot carries how low everybody is and the whole slide of the own player', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const b = enter(w, 'Ben', 9)
  stepArena(w, () => [{ ...idle(), view: 0 }])
  Object.assign(a, { slide: 0.41, low: 0.7, tired: 0.3, ducked: true })
  Object.assign(b, { slide: 0.2, low: 1 })
  const got = readSnapshot(writeSnapshot(w, writeScene(w, []), a, 1, []))
  const own = got?.self
  assert.ok(own)
  assert.ok(Math.abs(own.slide - 0.41) < 1e-5 && Math.abs(own.low - 0.7) < 1e-5 && Math.abs(own.tired - 0.3) < 1e-5)
  assert.equal(own.ducked, true)
  const lowOf = (id: number): number => got.scene.fighters.find((f) => f.id === id)?.low ?? -1
  assert.ok(Math.abs(lowOf(a.id) - 0.7) < 0.01)
  assert.equal(lowOf(b.id), 1)
  for (const f of got.scene.fighters) if (f.id !== a.id && f.id !== b.id) assert.equal(f.low, 0)
})

test('a snapshot whose own weapons make no sense is refused', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const scene = writeScene(w, [])
  const read = (): unknown => readSnapshot(writeSnapshot(w, scene, a, 1, []))
  assert.ok(read())
  a.slot = a.guns.length
  assert.equal(read(), null)
  a.slot = 0
  a.guns = []
  assert.equal(read(), null)
  a.alive = false
  assert.ok(read())
})

test('tools that shoot and guns that fly are left out, and numbers that are none refuse the picture', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const read = (event?: SimEvent): string[] | undefined =>
    readSnapshot(writeSnapshot(w, writeScene(w, event ? [{ tick: 0, event }] : []), a, 1, []))?.scene.news.map(
      (n) => n.event.type,
    )
  const shot: SimEvent = { type: 'shot', id: 1, weapon: 'heavy', bullet: 1, at: [0, 0, 0], dir: [0, 0, 1] }
  assert.deepEqual(read(shot), ['shot'])
  const thrown = { id: 1, variant: 0, thrown: 3, at: shot.at, dir: shot.dir }
  assert.deepEqual(read({ type: 'throw', kind: 'saw', ...thrown }), ['throw'])
  assert.deepEqual(read({ ...shot, weapon: 'saw' } as unknown as SimEvent), [])
  assert.deepEqual(read({ type: 'throw', kind: 'heavy', ...thrown } as unknown as SimEvent), [])
  assert.deepEqual(read({ type: 'spawn', id: 3 }), [])
  a.pos[1] = NaN
  assert.equal(read(), undefined)
})

test('a page reads the pictures of a newer server and leaves out what it does not know', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  a.pouch = undefined
  const shot: SimEvent = { type: 'shot', id: 1, weapon: 'heavy', bullet: 1, at: [0, 0, 0], dir: [0, 0, 1] }
  const news = [
    { tick: 0, event: shot },
    { tick: 0, event: shot },
  ]
  const today = writeSnapshot(w, writeScene(w, news), a, 1, [])
  const own = (today[2] << 8) | today[3]
  const scene = today.slice(4 + own)
  const masks = [w.panes.length, w.hazards.length].map((n) => 1 + Math.ceil(n / 8))
  const count = 8 + masks[0] + masks[1]
  const later = scene[count + 1]
  const pose = 15 + later
  const people: number[] = []
  let at = count + 2
  for (let i = 0; i < scene[count]; i++) {
    const alive = (scene[at + 2] & 1) !== 0
    const end = at + 3 + (alive ? pose : 0)
    people.push(...scene.slice(at, end), ...(alive ? [7, 7] : []))
    at = end
  }
  const event = [...scene.slice(at + 1, at + 3 + scene[at + 2])]
  const tomorrow = Uint8Array.from([
    ...today.slice(0, 2),
    (own + 5) >> 8,
    (own + 5) & 255,
    ...today.slice(4, 4 + own),
    ...[1, 2, 3, 4, 5],
    ...scene.slice(0, count + 1),
    later + 2,
    ...people,
    ...[3, 14, 3, 9, 9, 9, event[0], event[1] + 1, ...event.slice(2), 9, ...event],
    ...[8, 8, 8],
  ])
  const before = readSnapshot(today)
  const after = readSnapshot(tomorrow)
  assert.ok(before)
  assert.deepEqual(after, before)
})

test('the second rifle arrives by its name, and a page that has never heard of it keeps the picture', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const b = enter(w, 'Bo', 11)
  for (const [sent, shots, held, cause] of [
    ['repeater', 1, 'repeater', 'repeater'],
    ['tomorrow', 0, 'carbine', 'blast'],
  ] as const) {
    b.guns = [{ id: sent as WeaponId, ammo: 1, reserve: 0 }]
    b.slot = 0
    const weapon = sent as WeaponId
    const kill = { by: b.id, victim: a.id, cause: weapon, head: false, glass: false, slowed: false, distance: 9 }
    const news = [
      { tick: 0, event: { type: 'shot', id: b.id, weapon, bullet: 1, at: [0, 0, 0], dir: [0, 0, 1] } as SimEvent },
      { tick: 0, event: { type: 'kill', kill } as SimEvent },
    ]
    const scene = readSnapshot(writeSnapshot(w, writeScene(w, news), a, 1, []))?.scene
    assert.ok(scene, sent)
    assert.equal(scene.news.filter(({ event }) => event.type === 'shot').length, shots)
    const told = scene.news.find(({ event }) => event.type === 'kill')?.event
    assert.ok(told?.type === 'kill')
    assert.equal(told.kill.cause, cause)
    assert.equal(scene.fighters.find((f) => f.id === b.id)?.weapon, held)
  }
})

test('the copy ignores pictures of another town', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const mirror = createMirror(
    ground,
    () => 0,
    () => undefined,
  )
  const show = (news: Fresh[] = []): boolean => {
    w.tick += 2
    mirror.take(writeSnapshot(w, writeScene(w, news), a, 0, []))
    return mirror.ready
  }
  const where = { at: a.pos, dir: a.pos }
  assert.equal(show([{ tick: w.tick, event: { type: 'shatter', pane: 250, ...where } }]), false)
  assert.equal(show([{ tick: w.tick, event: { type: 'explode', hazard: 250, at: a.pos, radius: 5 } }]), false)
  const [barrel] = w.hazards
  w.hazards.push(barrel)
  assert.equal(show(), false)
  w.hazards.pop()
  assert.equal(show([{ tick: w.tick, event: { type: 'explode', hazard: 255, at: a.pos, radius: 5 } }]), true)
})

test('a hit from somebody who only just appeared names them', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const mirror = createMirror(
    ground,
    () => 0,
    () => undefined,
  )
  mirror.take(writeSnapshot(w, writeScene(w, []), a, 0, []))
  const b = enter(w, 'Ben', 10)
  const where = { at: a.pos, dir: a.pos }
  const hit: SimEvent = { type: 'hit', id: a.id, by: b.id, part: 'chest', damage: 10, killed: false, ...where }
  w.tick += 2
  mirror.take(writeSnapshot(w, writeScene(w, [{ tick: w.tick, event: hit }]), a, 0, []))
  const felt = mirror.step(idle()).find((e) => e.type === 'hit')
  assert.equal(felt?.id, mirror.world.player.id)
  assert.equal((felt?.by ?? -1) % 256, b.id)
})

test('names that come before the first picture are kept', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const mirror = createMirror(
    ground,
    () => 0,
    () => undefined,
  )
  mirror.who([
    { id: a.id, name: 'Ana', human: true, away: false, kills: 0, deaths: 0, points: 0, level: 1, look: 'diver' },
  ])
  mirror.take(writeSnapshot(w, writeScene(w, []), a, 0, []))
  assert.equal(mirror.world.player.name, 'Ana')
})

test('texts of the server are read with care', () => {
  const entry = {
    id: 3,
    name: 'Guest-AB12',
    human: true,
    away: false,
    kills: 4,
    deaths: 1,
    points: 900,
    level: 4,
    look: 'diver',
    ping: 48,
  } as const
  assert.deepEqual(readText(JSON.stringify({ t: 'who', list: [rowOf(entry), 5, ['x'], null] })), {
    t: 'who',
    list: [entry],
  })
  assert.deepEqual(readText('{"t":"welcome","people":3}'), { t: 'welcome', people: 3, friends: false })
  assert.deepEqual(readText('{"t":"welcome","friends":true}'), { t: 'welcome', people: 0, friends: true })
  assert.deepEqual(readText('{"t":"people","people":4}'), { t: 'people', people: 4 })
  for (const bad of ['', '[]', '{"t":"other"}', 'null', '{']) assert.equal(readText(bad), null)
  const said = JSON.parse(hello('dev:Ana')) as { profile: { protocol: number } }
  assert.equal(said.profile.protocol, PROTOCOL)
})

test('what the server says about friends is read with care', () => {
  const friends: Friends = {
    code: 'k7m3p9qx',
    gone: false,
    of: 'Ana',
    own: true,
    here: ['Ben'],
    coming: ['Cleo', 'Dora'],
    full: false,
    fill: 'nobody',
  }
  assert.deepEqual(readText(JSON.stringify({ t: 'friends', ...friends })), { t: 'friends', ...friends })
  const empty = { t: 'friends', code: '', gone: false, of: '', own: false, here: [], coming: [], full: false }
  for (const odd of [{}, { code: 7, of: null, here: 'Ben', coming: [3, '', null], fill: 'dogs', own: 1, gone: 'yes' }])
    assert.deepEqual(readText(JSON.stringify({ t: 'friends', ...odd })), { ...empty, fill: 'bots' })
  const long = readText(JSON.stringify({ t: 'friends', of: 'x'.repeat(900), here: ['y'.repeat(900)] }))
  assert.ok(long?.t === 'friends' && long.of.length === 32 && long.here[0].length === 32)
  for (const fill of FILLS) {
    const told = readText(JSON.stringify({ t: 'friends', fill }))
    assert.equal(told?.t === 'friends' && told.fill, fill)
  }
})

test('a code is short, hard to guess and has no letters that look alike', () => {
  let next = 0
  const counted = createCode((bytes) => bytes.map(() => next++))
  assert.equal(counted, '23456789')
  const codes = new Set(Array.from({ length: 2_000 }, () => createCode((bytes) => crypto.getRandomValues(bytes))))
  assert.equal(codes.size, 2_000)
  const letters = new Set([...codes].join(''))
  assert.equal(letters.size, 32)
  for (const alike of '01lo') assert.equal(letters.has(alike), false)
  for (const code of codes) assert.ok(isCode(code) && /^[A-Za-z0-9-]{1,32}$/.test(code))
  for (const bad of ['', 'k7m3p9q', 'k7m3p9qxx', 'K7M3P9QX', 'k7m3p9q0', 'k7m3p9q\n', 7, null, ['k7m3p9qx']])
    assert.equal(isCode(bad), false)
})

test('the roster says who somebody came as, and an older or newer server does no harm', () => {
  const told = (row: unknown[]): unknown => {
    const text = readText(JSON.stringify({ t: 'who', list: [row] }))
    return text?.t === 'who' ? text.list[0]?.look : undefined
  }
  assert.equal(told([3, 'Ana', 1, 0, 0, 0, 9, 'astronaut']), 'astronaut')
  assert.equal(told([3, 'Ana', 1, 0, 0, 0, 9]), FIRST_LOOK)
  assert.equal(told([3, 'Ana', 1, 0, 0, 0, 9, 'robot']), FIRST_LOOK)
  assert.equal(told([4, 'Custodian', 0, 0, 0, 0, 1]), null)
  const ana = { id: 3, name: 'Ana', human: true, away: false, kills: 0, deaths: 0, points: 0, level: 9 }
  assert.deepEqual(
    [rowOf({ ...ana, look: 'surgeon' }), rowOf({ ...ana, look: FIRST_LOOK }), rowOf({ ...ana, look: null })].map(
      (row) => row[7],
    ),
    ['surgeon', undefined, undefined],
  )
  assert.equal(rowOf({ ...ana, look: FIRST_LOOK }).length, 7)
})

test('a ping goes along with any look, and a list without it is read as before', () => {
  const read = (row: unknown[]): unknown => {
    const text = readText(JSON.stringify({ t: 'who', list: [row] }))
    return text?.t === 'who' ? [text.list[0]?.look, text.list[0]?.ping] : undefined
  }
  const ana = { id: 3, name: 'Ana', human: true, away: false, kills: 0, deaths: 0, points: 0, level: 9 }
  assert.deepEqual(read(rowOf({ ...ana, look: 'surgeon', ping: 31 })), ['surgeon', 31])
  assert.deepEqual(read(rowOf({ ...ana, look: FIRST_LOOK, ping: 31 })), [FIRST_LOOK, 31])
  assert.deepEqual(read([3, 'Ana', 1, 0, 0, 0, 9]), [FIRST_LOOK, 0])
})

test('everybody sees what somebody came as, whether the roster or the picture is there first', () => {
  const w = createArena(ground, 2)
  const a = enter(w, 'Ana', 9)
  const b = enter(w, 'Ben', 10)
  const mirror = createMirror(
    ground,
    () => 0,
    () => undefined,
  )
  const row = { name: 'Ben', human: true, away: false, kills: 0, deaths: 0, points: 0, level: 9 }
  const seen = (): unknown => mirror.world.actors.find((x) => x.name === 'Ben')?.look
  mirror.who([{ id: b.id, ...row, look: 'surgeon' }])
  for (let i = 0; i < 90; i++) {
    stepArena(w, () => [])
    mirror.take(writeSnapshot(w, writeScene(w, []), a, 0, []))
    mirror.step(idle())
  }
  assert.equal(seen(), 'surgeon')
  mirror.who([{ id: b.id, ...row, look: 'diver' }])
  assert.equal(seen(), 'diver')
})
