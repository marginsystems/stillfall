import assert from 'node:assert/strict'
import test from 'node:test'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { AWARDS, chainAward } from '../src/sim/awards.ts'
import { CHAIN, hurt } from '../src/sim/combat.ts'
import { nextTool, toss } from '../src/sim/gadgets.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, SimEvent, World } from '../src/sim/types.ts'
import { norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { createWorld, deploy, place, prepare, step } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())

function arena(foes: number): World {
  const w = createWorld(ground, 5, { allies: 0, foes, god: true })
  deploy(w)
  w.player.pos = [-28, 0, 40]
  for (const a of w.actors) a.shield = 0
  w.player.draw = 1
  w.player.cool = 0
  return w
}

function hold(w: World, spots: Vec3[]): void {
  spots.forEach((s, i) => {
    const a = w.actors[i + 1]
    if (!a.alive) return
    a.pos = [...s]
    a.vel = [0, 0, 0]
  })
}

function play(w: World, spots: Vec3[], n: number, fire = true): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < n; i++) {
    hold(w, spots)
    const d = norm(sub(partAt(w.actors[1], 'chest'), eyeOf(w.player)))
    out.push(...step(w, { ...idle(yawOf(d), pitchOf(d)), fire: fire && i === 0 }))
  }
  return out
}

const slay = (w: World, a: Actor): void => {
  place(w, a, { at: [-28, 0, 0], yaw: 0, team: 1 })
  a.shield = 0
  hurt(w, a, w.player, 500, 'chest', a.pos, [0, 0, -1], 'carbine')
}

test('a saw blade cuts through two foes in a line', () => {
  const w = arena(2)
  w.player.slot = 3
  const events = play(
    w,
    [
      [-28, 0, 28],
      [-28, 0, 22],
    ],
    60,
  )
  assert.equal(events.filter((e) => e.type === 'throw').length, 1)
  assert.ok(!w.actors[1].alive && !w.actors[2].alive)
  assert.ok(events.some((e) => e.type === 'score' && e.label === 'Cut short'))
  assert.ok(events.some((e) => e.type === 'chain' && e.count === 2))
})

test('a saw blade ricochets off walls and then drops', () => {
  const w = arena(0)
  w.player.pos = [-28, 0, 24]
  w.player.slot = 3
  const t = toss(w, w.player, 'saw', [1, 0, 0], 0)
  const events: SimEvent[] = []
  for (let i = 0; i < 400; i++) events.push(...step(w, idle()))
  assert.ok(events.some((e) => e.type === 'clank'))
  assert.ok(t.bounces >= 1)
  assert.ok(!t.live || t.age > 5)
})

test('thrown tools knock foes down and cycle through variants', () => {
  for (const gap of [6, 14, 24]) {
    const w = arena(1)
    w.player.slot = 4
    play(w, [[-28, 0, 40 - gap]], 90)
    assert.ok(!w.actors[1].alive, `missed at ${gap} m`)
    assert.equal(nextTool(w), 1)
  }
})

test('a missed tool comes to rest and is cleared', () => {
  const w = arena(0)
  w.player.slot = 4
  const t = toss(w, w.player, 'tools', norm([0, -0.4, -1]), 0)
  for (let i = 0; i < 240; i++) step(w, idle())
  assert.ok(t.rest > 0)
  for (let i = 0; i < 400; i++) step(w, idle())
  assert.equal(w.thrown.length, 0)
})

test('kill chains survive short gaps and end after a long one', () => {
  const w = arena(1)
  const foe = w.actors[1]
  slay(w, foe)
  assert.ok(w.events.some((e) => e.type === 'chain' && e.first))
  w.real += 8
  slay(w, foe)
  w.real += 8
  slay(w, foe)
  assert.equal(w.chain, 3)
  assert.equal(AWARDS[chainAward(3)].title, 'Triple kill')
  assert.equal(AWARDS[chainAward(20)].title, 'Out of time')
  w.real += CHAIN + 1
  slay(w, foe)
  assert.equal(w.chain, 1)
})
