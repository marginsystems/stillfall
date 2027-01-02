import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost } from '../src/net/host.ts'
import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import type { Arena, Order } from '../src/sim/arena.ts'
import { partAt } from '../src/sim/body.ts'
import { BUBBLE, canHold, ownerOver } from '../src/sim/bubble.ts'
import { hurt } from '../src/sim/combat.ts'
import { personOf } from '../src/sim/person.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, SimEvent } from '../src/sim/types.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { createVisitor, createWeather, loadGround } from '../tools/net-rig.ts'

const ground = prepare(yard())
type Play = (a: Actor) => Partial<Order>

function run(w: Arena, steps: number, play: Play = () => ({})): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < steps; i++)
    out.push(...stepArena(w, (a) => [{ ...idle(a.yaw, a.pitch), view: w.tick, ...play(a) }]))
  return out
}

function meet(...places: number[]): { w: Arena; who: Actor[] } {
  const w = createArena(ground, 5, { crowd: 0 })
  const who = places.map((z, i) => {
    const a = enter(w, ['Ana', 'Ben', 'Cleo'][i], i + 1)
    Object.assign(a, { pos: [-28, 0, z], prev: [-28, 0, z], vel: [0, 0, 0], shield: 0, draw: 1, cool: 0 })
    personOf(w, a).charge = 1
    return a
  })
  return { w, who }
}

const press =
  (...who: Actor[]): Play =>
  (a) => ({ slow: who.includes(a) })

const closed = (events: readonly SimEvent[], a: Actor): SimEvent | undefined =>
  events.find((e) => e.type === 'slow' && e.id === a.id && !e.on)

const hit = (w: Arena, by: Actor | undefined, v: Actor, damage = 10): void =>
  hurt(w, v, by, damage, 'chest', partAt(v, 'chest'), [0, 0, 1], 'carbine')

test('one hit breaks the bubble and takes the rest of its time', () => {
  const { w, who } = meet(40, 10)
  const [ana, ben] = who
  const me = personOf(w, ana)
  run(w, 1, press(ana))
  run(w, 30)
  assert.equal(me.slowing, true)
  hit(w, ben, ana)
  const end = closed(run(w, 1), ana)
  assert.ok(end?.type === 'slow' && end.broken)
  assert.equal(me.slowing, false)
  assert.ok(me.charge < 0.01, `${me.charge} left`)
  assert.equal(canHold(w, ana), false)
})

test('a hit that kills takes the charge too', () => {
  const { w, who } = meet(40, 10)
  const [ana, ben] = who
  run(w, 1, press(ana))
  run(w, 10)
  hit(w, ben, ana, 500)
  run(w, 1)
  assert.equal(ana.alive, false)
  assert.ok(personOf(w, ana).charge < 0.01)
})

test('a bot breaks it too, the fall of a bubble spares the others, and a scratch of their own does nothing', () => {
  const { w, who } = meet(40, 10, -30)
  const [ana, ben, cleo] = who
  run(w, 1, press(ana, ben, cleo))
  run(w, 20)
  hit(w, { ...ben, id: 77, human: false }, ana)
  hit(w, cleo, cleo, 4)
  hit(w, undefined, cleo, 4)
  const events = run(w, 1)
  assert.ok(closed(events, ana))
  assert.equal(closed(events, ben), undefined)
  assert.equal(closed(events, cleo), undefined)
  assert.ok(personOf(w, ben).slowing && personOf(w, cleo).slowing)
})

test('nobody opens a bubble inside the one of somebody else', () => {
  const { w, who } = meet(40, 40 - BUBBLE + 1)
  const [ana, ben] = who
  run(w, 1, press(ana))
  run(w, 5)
  assert.equal(ownerOver(w, ben), ana)
  assert.equal(canHold(w, ben), false)
  run(w, 1, press(ben))
  assert.equal(personOf(w, ben).slowing, false)
  assert.equal(personOf(w, ben).charge, 1)
  assert.equal(personOf(w, ana).slowing, true)
  ben.pos = [-28, 0, 40 - BUBBLE - 1]
  run(w, 1, press(ben))
  assert.equal(personOf(w, ben).slowing, true)
})

test('two open bubbles that meet leave the first one, and the other keeps its time', () => {
  const { w, who } = meet(40, 10)
  const [ana, ben] = who
  run(w, 1, press(ben))
  run(w, 20)
  run(w, 1, press(ana))
  run(w, 10)
  assert.ok(personOf(w, ana).slowing && personOf(w, ben).slowing)
  ana.pos = [-28, 0, 10 + BUBBLE - 1]
  const end = closed(run(w, 1), ana)
  assert.ok(end?.type === 'slow' && !end.broken)
  assert.ok(personOf(w, ana).charge > 0.8)
  assert.equal(personOf(w, ben).slowing, true)
})

test('both press in the same step: one bubble opens, and it is the same one every time', () => {
  const { w, who } = meet(40, 36)
  run(w, 1, press(...who))
  assert.deepEqual(
    who.map((a) => personOf(w, a).slowing),
    [true, false],
  )
})

test('a full charge lasts two and a half seconds, and the next one needs two fifths of it', () => {
  const { w, who } = meet(40)
  const me = personOf(w, who[0])
  run(w, 1, press(...who))
  let steps = 0
  while (me.slowing && steps < 600) {
    run(w, 1)
    steps++
  }
  assert.ok(Math.abs(steps * STEP - 2.5) < 0.1, `${steps * STEP} s`)
  me.charge = 0.35
  run(w, 1, press(...who))
  assert.equal(me.slowing, false)
  me.charge = 0.45
  run(w, 1, press(...who))
  assert.equal(me.slowing, true)
})

test('single player keeps its rules: a hit does not end stopped time, and a small charge starts it', () => {
  const w = createWorld(ground, 5, { allies: 0, foes: 1 })
  deploy(w)
  const me = w.player
  w.charge = 0.3
  step(w, { ...idle(), slow: true })
  assert.equal(w.slowing, true)
  me.shield = 0
  hurt(w, me, w.actors[1], 5, 'chest', partAt(me, 'chest'), [0, 0, 1], 'carbine')
  step(w, idle())
  assert.ok(me.health < me.maxHealth)
  assert.equal(w.slowing, true)
})

test('the page of the holder is told that a hit broke the bubble, and a page nearby sees it end', () => {
  const weather = createWeather({ rtt: 0.08, jitter: 0.01, loss: 0 })
  const host = createHost(loadGround(), 4, undefined, { crowd: 0 })
  const pages = [createVisitor(host, weather, 3), createVisitor(host, weather, 4)]
  const heard: SimEvent[] = []
  const go = (steps: number, slow = false): void => {
    for (let i = 0; i < steps; i++) {
      weather.pass()
      host.step()
      heard.push(...pages[0].mirror.step({ ...idle(), slow: slow && i === 0 }))
      pages[1].mirror.step(idle())
    }
  }
  const [ana, ben] = pages.map((p) => p.seat.actor)
  go(40)
  for (const a of [ana, ben]) a.shield = 0
  personOf(host.arena, ana).charge = 1
  go(30)
  go(30, true)
  const mine = pages[0].mirror.world
  const theirs = pages[1].mirror.world
  const seen = (): Actor | undefined => theirs.actors.find((a) => a !== theirs.player)
  assert.equal(mine.slowing, true)
  assert.ok((seen()?.person?.slow ?? 0) > 0.5)
  hurt(host.arena, ana, ben, 5, 'chest', partAt(ana, 'chest'), [0, 0, 1], 'carbine')
  go(40)
  assert.equal(mine.slowing, false)
  assert.ok(heard.some((e) => e.type === 'slow' && !e.on && e.broken))
  assert.equal(seen()?.person?.slowing, false)
  assert.ok((seen()?.person?.slow ?? 1) < 0.1)
})
