import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { legShare, legTime, PAUSE } from '../src/sim/collateral.ts'
import { launch } from '../src/sim/combat.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { SimEvent, World } from '../src/sim/types.ts'
import { norm, sub } from '../src/sim/vec.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { createRig } from '../src/view/camera.ts'
import { crossShot, groupShot } from '../src/view/crossing.ts'

const ground = prepare(yard())

function row(spots: Vec3[], cinema: boolean): World {
  const w = createWorld(ground, 9, { allies: 0, foes: spots.length, god: true, cinema })
  deploy(w)
  w.player.pos = [-28, 0, 40]
  w.player.slot = 0
  spots.forEach((s, i) => {
    const a = w.actors[i + 1]
    a.pos = [...s]
    a.prev = [...s]
    a.yaw = Math.PI
    a.shield = 0
  })
  return w
}

function shoot(w: World, spots: Vec3[], each?: () => void): SimEvent[] {
  launch(w, w.player, norm(sub(partAt(w.actors[1], 'head'), eyeOf(w.player))), 0)
  const out: SimEvent[] = []
  for (let i = 0; i < 900; i++) {
    spots.forEach((s, k) => {
      const a = w.actors[k + 1]
      if (!a.alive) return
      a.pos = [...s]
      a.vel = [0, 0, 0]
    })
    out.push(...step(w, idle()))
    each?.()
    if (i > 60 && !w.cinema && !w.bullets.some((b) => b.owner === w.player.id)) break
  }
  return out
}

const kills = (events: SimEvent[]): number => events.filter((e) => e.type === 'kill' && e.kill.by === 1).length

test('a sniper round carries on into the foe behind', () => {
  const spots: Vec3[] = [
    [-28, 0, 15],
    [-27.7, 0, 10],
    [-20, 0, 8],
  ]
  const w = row(spots, false)
  const events = shoot(w, spots)
  assert.equal(kills(events), 2)
  assert.ok(w.actors[3].alive)
  assert.ok(events.some((e) => e.type === 'score' && e.label === 'One shot, two down'))
})

test('the bullet camera follows one round through three foes', () => {
  const spots: Vec3[] = [
    [-28, 0, 20],
    [-28, 0, 15],
    [-28.2, 0, 9],
    [-28.2, 0, 4],
  ]
  const w = row(spots, true)
  w.cinemaAt = -10
  const rig = createRig()
  const cam = new PerspectiveCamera(60, 16 / 9, 0.05, 3000)
  const kick = new Vector3()
  let legs = 0
  const events = shoot(w, spots, () => {
    legs = Math.max(legs, w.cinema?.passed?.length ?? 0)
    rig.update(w, cam, 1, STEP, 0, 0, kick, false)
    assert.ok(cam.position.toArray().every(Number.isFinite))
  })
  assert.ok(events.some((e) => e.type === 'cinema' && e.on))
  assert.equal(legs, 2)
  assert.equal(kills(events), 3)
  assert.ok(w.actors[4].alive)
  assert.equal(w.cinema, null)
})

test('a shielded foe in the way ends the line', () => {
  const spots: Vec3[] = [
    [-28, 0, 20],
    [-28, 0, 15],
    [-28, 0, 10],
  ]
  const w = row(spots, true)
  w.cinemaAt = -10
  w.actors[2].shield = 60
  const events = shoot(w, spots, () => assert.equal(w.cinema?.passed, undefined))
  assert.equal(kills(events), 1)
  assert.ok(w.actors[3].alive)
})

test('each death on the line names the foe that follows', () => {
  const spots: Vec3[] = [
    [-28, 0, 20],
    [-28, 0, 15],
  ]
  const w = row(spots, true)
  w.cinemaAt = -10
  const deaths = shoot(w, spots).flatMap((e) => (e.type === 'death' ? [e] : []))
  assert.equal(deaths.length, 2)
  assert.ok(deaths.every((e) => e.filmed && e.through))
  assert.equal(deaths[0].next?.id, w.actors[2].id)
  assert.equal(deaths[1].next, undefined)
})

test('a lone foe keeps the single-target camera', () => {
  const spots: Vec3[] = [
    [-28, 0, 15],
    [-24, 0, 12],
  ]
  const w = row(spots, true)
  const events = shoot(w, spots, () => assert.equal(w.cinema?.passed, undefined))
  assert.equal(kills(events), 1)
})

test('the crossing shot runs from one hole to the next target', () => {
  const total = legTime(5)
  assert.equal(legShare(0, total, 5), 0)
  assert.ok(legShare(PAUSE, total, 5) < 0.2)
  assert.equal(legShare(total, total, 5), 1)
  for (const dive of [true, false]) {
    let last: Vec3 | null = null
    for (let t = 0; t <= total; t += STEP) {
      const s = crossShot({
        hole: [0, 1.6, 0],
        axis: [0, 0, -1],
        goal: [0, 1.6, -5],
        part: 'head',
        next: 'head',
        t,
        total,
        side: 1,
        dive,
      })
      if (last) assert.ok(Math.hypot(s.pos[0] - last[0], s.pos[1] - last[1], s.pos[2] - last[2]) < 0.5)
      last = s.pos
    }
  }
  const g = groupShot(
    [
      [0, 1, 0],
      [0, 1, -6],
    ],
    [0, 0, -1],
    1,
    0.5,
    0,
  )
  assert.equal(g.look[2], -3)
})
