import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { LOBBY, standIns } from '../src/game/standin.ts'
import { idle } from '../src/sim/player.ts'
import { parseLevel } from '../src/sim/parse.ts'
import type { Cinema, World } from '../src/sim/types.ts'
import { callBoss, createWorld, deploy, inSight, prepare, RESPAWN, step } from '../src/sim/world.ts'

const ground = prepare(parseLevel(JSON.parse(readFileSync('public/world/level.json', 'utf8'))))

const entered = (seed: number): World => {
  const w = createWorld(ground, seed, { god: true })
  deploy(w)
  return w
}

test('every soldier a match can bring is drawn before the title shows', () => {
  const looks = (w: World): string[] =>
    w.actors.filter((a) => a !== w.player).map((a) => `${a.team} ${a.kind} ${a.guns[0].id}`)
  const match = entered(2)
  callBoss(match)
  const drawn = new Set([
    ...looks(createWorld(ground, 1, LOBBY)),
    ...standIns([0, 1.9, 0], [0, 0, -1]).map((p) => `${p.team} ${p.kind} ${p.weapon}`),
  ])
  assert.deepEqual(
    looks(match).filter((look) => !drawn.has(look)),
    [],
  )
})

test('the warden does not come in where the player can see him', () => {
  const w = entered(3)
  assert.ok(inSight(w, w.level.boss.at), 'the street is open from the entrance to his place')
  const boss = callBoss(w)
  assert.ok(!inSight(w, boss.pos))
  assert.ok(boss.pos[2] < 0, 'he comes from his own side')
})

test('the warden takes his place on the street when it is out of sight', () => {
  const w = entered(3)
  w.player.pos = [...w.level.spawns[0].at]
  assert.ok(!inSight(w, w.level.boss.at))
  assert.deepEqual(callBoss(w).pos, w.level.boss.at)
})

test('the warden waits until the player is back on their feet', () => {
  const w = entered(5)
  w.rules.bossAt = 0
  w.player.alive = false
  w.player.deadFor = 0
  step(w, idle())
  assert.equal(w.boss, 'waiting')
  w.player.deadFor = RESPAWN
  step(w, idle())
  assert.ok(w.player.alive)
  const boss = w.actors.find((a) => a.kind === 'warden')
  assert.ok(boss && !inSight(w, boss.pos))
})

test('the warden waits for the bullet camera to end', () => {
  const w = entered(4)
  w.rules.bossAt = 0
  const cinema: Cinema = {
    bullet: 0,
    target: w.actors[1].id,
    phase: 'after',
    t: 0,
    total: 2,
    length: 40,
    at: [0, 1, 0],
    dir: [0, 0, -1],
    from: [0, 1, 40],
    part: 'head',
  }
  w.cinema = cinema
  step(w, idle())
  assert.equal(w.boss, 'waiting')
  w.cinema = null
  step(w, idle())
  assert.equal(w.boss, 'here')
})
