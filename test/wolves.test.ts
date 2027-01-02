import assert from 'node:assert/strict'
import test from 'node:test'
import { createMirror } from '../src/net/mirror.ts'
import { readSnapshot, writeScene, writeSnapshot } from '../src/net/scene.ts'
import { createArena, enter, stepArena } from '../src/sim/arena.ts'
import { eyeOf } from '../src/sim/body.ts'
import { launch, stepBullets } from '../src/sim/combat.ts'
import { worth } from '../src/sim/ladder.ts'
import { idle } from '../src/sim/player.ts'
import type { World } from '../src/sim/types.ts'
import { add, copy, dist, heading, norm, sub, up } from '../src/sim/vec.ts'
import { rayWolf, stepWolves } from '../src/sim/wolves.ts'
import { createWorld, deploy, prepare, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const grove = prepare({ ...yard(), blackbriar: true })

function meet(distance = 1.18): World {
  const w = createWorld(grove, 42, { allies: 0, foes: 0 })
  deploy(w)
  const wolf = w.wolves[0]
  w.player.pos = add(wolf.pos, heading(wolf.yaw), distance)
  w.player.shield = 0
  return w
}

function wait(w: World, n: number): void {
  for (let i = 0; i < n; i++) stepWolves(w, STEP)
}

test('two wolves patrol Blackbriar on the simulation clock, none in the town', () => {
  assert.equal(createWorld(prepare(yard()), 1).wolves.length, 0)
  const a = meet(24)
  const b = meet(24)
  assert.equal(a.wolves.length, 2)
  const at = copy(a.wolves[0].pos)
  wait(a, 135)
  wait(b, 135)
  assert.deepEqual(a.wolves, b.wolves)
  assert.ok(dist(at, a.wolves[0].pos) > 1)
})

test('a pounce warns first, lands once, then gives time to recover and cannot kill', () => {
  const w = meet()
  wait(w, 30)
  assert.ok(w.wolves[0].bite > 0)
  assert.equal(w.player.health, 100)
  wait(w, 80)
  assert.equal(w.player.health, 92)
  assert.equal(w.events.filter((e) => e.type === 'hit').length, 1)
  const frail = meet()
  frail.player.health = 4
  wait(frail, 50)
  assert.equal(frail.player.health, 1)
  assert.equal(frail.player.alive, true)
})

test('backing away during the warning, gaining a shield or stepping behind cover avoids the bite', () => {
  const dodge = meet()
  wait(dodge, 20)
  dodge.player.pos[0] += 4
  wait(dodge, 25)
  assert.equal(dodge.player.health, 100)
  const shield = meet()
  wait(shield, 20)
  shield.player.shield = 1
  wait(shield, 25)
  assert.equal(shield.player.health, 100)
  const wall = meet()
  const wolf = wall.wolves[0]
  wait(wall, 20)
  wolf.pos = [5, 0, -3.3]
  wolf.home = copy(wolf.pos)
  wolf.yaw = 0
  wall.player.pos = [5, 0, -4.7]
  wait(wall, 25)
  assert.equal(wall.player.health, 100)
})

test('swept rounds strike the wolf before anything farther, without awarding a kill or rank points', () => {
  const w = meet(8)
  const wolf = w.wolves[0]
  const aim = norm(sub(up(wolf.pos, 0.68), eyeOf(w.player)))
  const bullet = launch(w, w.player, aim, 0)
  stepBullets(w, STEP * 3)
  assert.ok(bullet.dead)
  assert.equal(wolf.health, 0)
  assert.equal(w.player.kills, 0)
  assert.deepEqual(w.score, [0, 0])
  assert.equal(
    w.events.reduce((n, e) => n + worth(e, w.player.id), 0),
    0,
  )
  assert.equal(rayWolf(w, eyeOf(w.player), aim, 10), null)
  assert.equal(
    w.events.some((e) => e.type === 'impact' && e.surface === 'flesh'),
    true,
  )
  wait(w, 46 * 60)
  assert.equal(wolf.health, 0)
  w.player.pos = [0, 0, 50]
  wait(w, 1)
  assert.ok(wolf.health > 0)
})

test('a wall shields a wolf from a rifle', () => {
  const w = meet()
  w.wolves[0].pos = [0, 0, -5]
  w.player.pos = [0, 0, 5]
  launch(w, w.player, norm([0, -0.98, -10]), 0)
  stepBullets(w, 0.1)
  assert.equal(w.wolves[0].health, 44)
  assert.equal(
    w.events.some((e) => e.type === 'impact' && e.surface === 'concrete'),
    true,
  )
})

test('Full Stop slows the windup and a lethal shot cancels contact', () => {
  const w = meet()
  w.rules.free = true
  w.halt = { by: w.player.side, begin: -30, end: 180 }
  wait(w, 60)
  const wolf = w.wolves[0]
  assert.ok(wolf.bite > 0 && wolf.bite < 0.2)
  assert.equal(w.player.health, 100)
  w.halt = undefined
  launch(w, w.player, norm(sub(up(wolf.pos, 0.68), eyeOf(w.player))), 0)
  stepBullets(w, STEP)
  assert.equal(wolf.health, 0)
  wait(w, 60)
  assert.equal(w.player.health, 100)
})

test('the match sends a late joiner the pounce and a death without predicting another bite', () => {
  const w = createArena(grove, 23, { crowd: 0 })
  const a = enter(w, 'Ana', 71)
  const wolf = w.wolves[0]
  wolf.pos[0] += 2
  a.pos = add(wolf.pos, heading(wolf.yaw), 1.2)
  a.shield = 0
  for (let i = 0; i < 26; i++) stepArena(w, () => [])
  const bytes = (): Uint8Array => writeSnapshot(w, writeScene(w, []), a, 0, [])
  const mirror = createMirror(
    grove,
    () => w.real,
    () => undefined,
  )
  const snapshot = readSnapshot(bytes())
  const seen = snapshot?.scene.wolves?.[0]
  assert.ok(seen && Math.abs(seen.bite - wolf.bite) < 0.004 && seen.bite > 0.3)
  mirror.take(bytes())
  mirror.step(idle())
  assert.deepEqual(mirror.world.wolves[0].prev.pos, seen.pos)
  for (let i = 0; i < 19; i++) mirror.step(idle())
  assert.equal(mirror.world.player.health, 100)
  assert.equal(mirror.world.wolves[0].bite, seen.bite)
  wolf.health = 0
  w.tick += 12
  mirror.take(bytes())
  for (let i = 0; i < 20; i++) mirror.step(idle())
  assert.equal(mirror.world.wolves[0].health, 0)
})
