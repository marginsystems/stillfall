import assert from 'node:assert/strict'
import test from 'node:test'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { cast, clear, floorAt, push } from '../src/sim/collide.ts'
import { bulletRate, damageOf, explode, hurt, launch } from '../src/sim/combat.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { findPath } from '../src/sim/nav.ts'
import { parseLevel } from '../src/sim/parse.ts'
import { createPilot, pilot } from '../src/sim/pilot.ts'
import { AFTERMATH, idle, LINGER } from '../src/sim/player.ts'
import type { Actor, Controls, SimEvent, World } from '../src/sim/types.ts'
import { dist, norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { callBoss, createWorld, deploy, lastMinute, prepare, RULES, step, STEP, warm } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())

function duel(gap = 40): { w: World; foe: Actor } {
  const w = createWorld(ground, 3, { allies: 0, foes: 1 })
  deploy(w)
  const foe = w.actors[1]
  w.player.pos = [-9, 0, 45]
  foe.pos = [-9, 0, 45 - gap]
  foe.yaw = Math.PI
  w.player.shield = foe.shield = 0
  w.player.draw = 1
  w.player.cool = 0
  return { w, foe }
}

function aimAt(w: World, at: Vec3, extra: Partial<Controls> = {}): Controls {
  const d = norm(sub(at, eyeOf(w.player)))
  return { ...idle(yawOf(d), pitchOf(d)), ...extra }
}

function run(w: World, n: number, c: (i: number) => Controls): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < n; i++) out.push(...step(w, c(i)))
  return out
}

test('rays stop at walls and bodies slide along them', () => {
  const hit = cast(ground.field, [0, 1, 10], [0, 0, -1], 50)
  assert.ok(hit && Math.abs(hit.t - 7) < 1e-6)
  assert.deepEqual(hit.normal, [0, 0, 1])
  assert.ok(clear(ground.field, [-9, 1.6, 50], [-9, 1.6, -50]))
  const p: Vec3 = [0, 0, 3.1]
  push(ground.field, p, 0.35, 1.8)
  assert.ok(Math.abs(p[2] - 3.35) < 1e-6)
  assert.equal(floorAt(ground.field, 0, 0, 3), 3)
})

test('a path climbs the stairs', () => {
  const path = findPath(ground.nav, [-10, 0, 10], [0, 3, 0])
  assert.ok(path.length > 0)
  assert.ok(Math.abs(path[path.length - 1][1] - 3) < 0.01)
})

test('the player walks up the stairs', () => {
  const w = createWorld(ground, 1, { allies: 0, foes: 0 })
  deploy(w)
  w.player.pos = [9, 0, 0]
  run(w, 150, () => ({ ...idle(Math.PI / 2), forward: 1 }))
  assert.ok(w.player.pos[1] > 2.9, `reached ${w.player.pos.join()}`)
})

test('a scoped headshot kills and plays the bullet camera', () => {
  const { w, foe } = duel()
  const hold = (): void => {
    foe.pos = [-9, 0, 5]
    foe.vel = [0, 0, 0]
  }
  run(w, 30, () => (hold(), aimAt(w, partAt(foe, 'head'), { aim: true })))
  let after = 0
  let slowest = 1
  const events = run(w, 600, (i) => {
    if (foe.alive) hold()
    if (w.cinema?.phase === 'after') {
      assert.equal(w.cinema.through, true)
      after += STEP
      slowest = Math.min(slowest, w.scale)
    }
    return aimAt(w, partAt(foe, 'head'), { aim: i < 5, fire: i === 0 })
  })
  const kinds = events.map((e) => e.type)
  assert.ok(kinds.includes('cinema'))
  assert.ok(slowest < 0.1, `held at ${slowest}`)
  assert.ok(Math.abs(after - (AFTERMATH + LINGER)) < 0.1, `lasted ${after}`)
  const kill = events.find((e) => e.type === 'kill')
  assert.ok(kill && kill.type === 'kill' && kill.kill.head)
  assert.equal(w.cinema, null)
  assert.equal(w.score[0], 1)
  assert.ok(w.points >= 150)
})

test('glass breaks when shot through', () => {
  const w = createWorld(ground, 1, { allies: 0, foes: 0 })
  deploy(w)
  w.player.pos = [0, 0, 40]
  const events = run(w, 60, (i) => aimAt(w, [0, 1.5, 30], { fire: i === 40 }))
  assert.ok(events.some((e) => e.type === 'shatter'))
})

test('a blast kills nearby foes', () => {
  const { w, foe } = duel()
  foe.pos = [-9, 0, 22]
  w.hazards[0].by = w.player.id
  explode(w, 0)
  assert.equal(foe.alive, false)
})

test('stopped time drains and returns', () => {
  const w = createWorld(ground, 1, { allies: 0, foes: 0 })
  deploy(w)
  run(w, 30, (i) => ({ ...idle(), slow: i === 0 }))
  assert.ok(w.scale < 0.3)
  run(w, 400, () => idle())
  assert.equal(w.slowing, false)
  assert.equal(w.scale, 1)
})

test('reloading refills the magazine', () => {
  const w = createWorld(ground, 1, { allies: 0, foes: 0 })
  deploy(w)
  w.player.guns[1].ammo = 3
  run(w, 200, (i) => ({ ...idle(), slot: i === 0 ? 1 : -1, reload: i === 30 }))
  assert.equal(w.player.guns[1].ammo, 30)
  assert.equal(w.player.guns[1].reserve, 153)
})

test('the player comes back after dying and the warden arrives', () => {
  const { w, foe } = duel()
  hurt(w, w.player, foe, 500, 'chest', w.player.pos, [0, 0, 1], 'carbine')
  assert.equal(w.player.alive, false)
  run(w, 300, () => idle())
  assert.ok(w.player.alive)
  const boss = callBoss(w)
  const start = [...boss.pos] as Vec3
  run(w, 240, () => idle())
  assert.ok(dist(start, boss.pos) > 3)
})

test('the same seed gives the same fight', () => {
  const play = (): string => {
    const w = createWorld(ground, 11)
    warm(w, 5)
    deploy(w)
    const k = createPilot(5)
    run(w, 1800, () => pilot(w, k, STEP))
    return JSON.stringify([w.score, w.points, w.actors.map((a) => a.pos)])
  }
  assert.equal(play(), play())
})

test('bots fight each other and the pilot scores', () => {
  const w = createWorld(ground, 21, { god: true })
  warm(w, 10)
  deploy(w)
  const k = createPilot(2)
  run(w, 60 * 90, () => pilot(w, k, STEP))
  assert.ok(w.score[0] + w.score[1] > 5, `score ${w.score.join()}`)
  assert.ok(w.player.kills > 0)
})

test('a broken level is refused', () => {
  assert.equal(parseLevel(JSON.parse(JSON.stringify(yard()))).half, 60)
  assert.throws(() => parseLevel({ ...yard(), solids: [{ c: [0, 0], h: [1, 1, 1], yaw: 0 }] }))
})

test('stopped time favours the player and the warden is weak from behind', () => {
  const { w, foe } = duel()
  assert.ok(RULES.goal > 0)
  w.rules.cinema = false
  const mine = launch(w, w.player, [0, 0, -1], 0)
  const theirs = launch(w, foe, [0, 0, 1], 0)
  assert.equal(bulletRate(w, mine), 1)
  w.slow = 1
  assert.ok(bulletRate(w, mine) > bulletRate(w, theirs))
  const boss = callBoss(w)
  assert.ok(damageOf(w, mine, w.player, boss, 'pack') > 3 * damageOf(w, mine, w.player, boss, 'chest'))
})

test('a hit shoves the player along the shot', () => {
  const { w, foe } = duel()
  w.player.vel = [0, 0, 0]
  hurt(w, w.player, foe, 9, 'chest', w.player.pos, [0, 0, 1], 'carbine')
  assert.ok(w.player.vel[2] > 0.3)
})

test('being shot never pushes hard enough to spoil the answer, a blade does', () => {
  for (const [cause, lo, hi] of [
    ['sniper', 0.3, 1.1],
    ['carbine', 0.3, 1.1],
    ['knife', 3, 5],
  ] as const) {
    const { w, foe } = duel()
    w.player.vel = [0, 0, 0]
    hurt(w, w.player, foe, 90, 'chest', w.player.pos, [0, 0, 1], cause)
    assert.ok(w.player.vel[2] > lo && w.player.vel[2] < hi, `${cause} ${w.player.vel[2]}`)
  }
})

test('the last minute is announced in a match, but not in a short round or after the end', () => {
  const w = createWorld(ground, 1)
  w.clock = RULES.length - 61
  assert.equal(lastMinute(w), false)
  w.clock = RULES.length - 59
  assert.equal(lastMinute(w), true)
  w.over = true
  assert.equal(lastMinute(w), false)
  const brief = createWorld(ground, 1, { length: 45 })
  assert.equal(lastMinute(brief), false)
})
