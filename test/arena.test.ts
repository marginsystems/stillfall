import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ARENA,
  BOARD,
  CROWD,
  createArena,
  enter,
  leave,
  people,
  REDEPLOY,
  setAway,
  stepArena,
  waits,
} from '../src/sim/arena.ts'
import type { Arena, Order } from '../src/sim/arena.ts'
import { eyeOf, partAt } from '../src/sim/body.ts'
import { BUBBLE } from '../src/sim/bubble.ts'
import { cast } from '../src/sim/collide.ts'
import { hurt } from '../src/sim/combat.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { FARTHEST } from '../src/sim/past.ts'
import { personOf } from '../src/sim/person.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, SimEvent } from '../src/sim/types.ts'
import { dist, heading, norm, pitchOf, sub, yawOf } from '../src/sim/vec.ts'
import { prepare, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'
import { loadGround } from '../tools/net-rig.ts'

const ground = prepare(yard())
type Play = (a: Actor) => Partial<Order>

const ordered = (w: Arena, play: Play) => (a: Actor) => [{ ...idle(a.yaw, a.pitch), view: w.tick, ...play(a) }]

function run(w: Arena, steps: number, play: Play = () => ({})): SimEvent[] {
  const out: SimEvent[] = []
  for (let i = 0; i < steps; i++) out.push(...stepArena(w, ordered(w, play)))
  return out
}

function duel(...names: string[]): { w: Arena; who: Actor[] } {
  const w = createArena(ground, 5)
  const who = names.map((n, i) => enter(w, n, i + 1))
  w.actors = who
  for (const a of who) Object.assign(a, { shield: 0, draw: 1, cool: 0 })
  return { w, who }
}

function aimAt(from: Actor, to: Vec3): { yaw: number; pitch: number } {
  const d = norm(sub(to, eyeOf(from)))
  return { yaw: yawOf(d), pitch: pitchOf(d) }
}

function stand(a: Actor, at: Vec3): void {
  Object.assign(a, { pos: [...at], prev: [...at], vel: [0, 0, 0] })
}

test('bots fill the match and make room for people', () => {
  const w = createArena(ground, 1)
  assert.equal(w.actors.length, CROWD)
  for (let n = 1; n <= 4; n++) {
    enter(w, `Guest ${n}`, n).alive = false
    run(w, 30)
    assert.equal(w.actors.length, CROWD)
    assert.equal(people(w).length, n)
  }
})

test('without bots only people are in the match, and its clock waits for the second one', () => {
  const w = createArena(ground, 1, { crowd: 0 })
  assert.equal(w.actors.length, 0)
  const ana = enter(w, 'Ana', 1)
  run(w, 120)
  assert.deepEqual(w.actors, [ana])
  assert.equal(ana.alive, true)
  assert.deepEqual([waits(w), w.clock], [true, 0])
  const ben = enter(w, 'Ben', 2)
  run(w, 60)
  assert.equal(waits(w), false)
  assert.ok(Math.abs(w.clock - 1) < 0.02, `${w.clock} s`)
  setAway(w, ben, true)
  run(w, 60)
  assert.ok(Math.abs(w.clock - 1) < 0.02, 'a pause of the other stops it, too')
  setAway(w, ben, false)
  ben.kills = ARENA.goal
  run(w, Math.ceil(BOARD / STEP) + 4)
  assert.deepEqual([w.round, w.actors.length, people(w).every((a) => a.alive)], [2, 2, true])
})

test('a bot says so in its name, and one that has just fallen stays where it lies', () => {
  const w = createArena(ground, 1)
  const bots = [...w.actors]
  assert.ok(bots.every((a) => a.name.startsWith('Bot ')))
  for (const a of bots) Object.assign(a, { alive: false, deadFor: 0 })
  enter(w, 'Ana', 1).alive = false
  run(w, 30)
  assert.ok(bots.every((a) => w.actors.includes(a)))
})

test('bots leave a running match where nobody sees it, and come back at once', () => {
  const w = createArena(loadGround(), 1)
  const ana = enter(w, 'Ana', 1)
  const keep = (): void => void Object.assign(ana, { shield: 1, health: ana.maxHealth })
  const bots = (): number => w.actors.length - people(w).length
  const gone: boolean[] = []
  w.rules.crowd = 0
  for (let i = 0; i < 60 * 90 && bots() > 0; i++) {
    keep()
    const before = new Map(w.actors.map((a) => [a, a.alive]))
    run(w, 1)
    for (const [a, alive] of before) if (!w.actors.includes(a)) gone.push(alive && !!sightOf(ana, a))
  }
  assert.equal(bots(), 0)
  assert.ok(gone.length >= CROWD - 1 && gone.every((seen) => !seen))
  w.rules.crowd = CROWD
  run(w, 1)
  assert.equal(w.actors.length, CROWD)

  function sightOf(from: Actor, to: Actor): boolean {
    const way = sub(partAt(to, 'chest'), eyeOf(from))
    const far = dist(partAt(to, 'chest'), eyeOf(from))
    return far < 60 && (cast(w.field, eyeOf(from), norm(way), far)?.t ?? far) >= far - 0.4
  }
})

test('a person who leaves in the middle of a fight takes nothing with them', () => {
  const { w, who } = duel('Ana', 'Ben')
  const [ana, ben] = who
  stand(ana, [-28, 0, 40])
  stand(ben, [-28, 0, 20])
  run(w, 2, (a) => (a === ana ? { ...aimAt(ana, partAt(ben, 'chest')), fire: true, slot: 1 } : {}))
  leave(w, ben)
  assert.doesNotThrow(() => run(w, 240))
  assert.equal(w.actors.includes(ben), false)
  assert.equal(people(w).length, 1)
})

test('a person who rests leaves the town once it is calm, and comes back where nobody is', () => {
  const { w, who } = duel('Ana')
  const calm = (steps: number): void => {
    for (let i = 0; i < steps; i++) {
      for (const a of w.actors) if (!a.human) Object.assign(a, { alive: false, deadFor: 0 })
      run(w, 1)
    }
  }
  setAway(w, who[0], true)
  calm(60)
  assert.equal(who[0].alive, true)
  calm(180)
  assert.equal(who[0].alive, false)
  calm(60 * 8)
  assert.equal(who[0].alive, false)
  setAway(w, who[0], false)
  calm(2)
  assert.equal(who[0].alive, true)
})

test('a fallen person waits a moment, then the trigger brings them back', () => {
  const { w, who } = duel('Ana')
  who[0].alive = false
  who[0].deadFor = 0
  run(w, 150, () => ({ jump: true }))
  assert.equal(who[0].alive, false)
  run(w, 60, (a) => ({ jump: a.deadFor > REDEPLOY + 0.1 }))
  assert.equal(who[0].alive, true)
})

test('a round ends at the goal, shows the board, and the next one starts with everybody in it', () => {
  const { w, who } = duel('Ana', 'Ben')
  who[0].kills = ARENA.goal
  const events = run(w, 2)
  assert.ok(events.some((e) => e.type === 'over'))
  assert.equal(w.over, true)
  const before = who[1].health
  run(w, 60, (a) => ({ fire: a === who[0] }))
  assert.equal(who[1].health, before)
  run(w, Math.ceil(BOARD / STEP) + 2)
  assert.equal(w.over, false)
  assert.equal(w.round, 2)
  assert.equal(who[0].kills, 0)
  for (const a of who) assert.ok(a.alive && w.actors.includes(a))
})

test('when a round is over everybody walks on, and nobody fires or gets hurt', () => {
  const w = createArena(loadGround(), 5)
  const ana = enter(w, 'Ana', 1)
  ana.kills = ARENA.goal
  run(w, 1)
  assert.equal(w.over, true)
  ana.shield = 0
  ana.pos[1] += 0.8
  const from: Vec3 = [...ana.pos]
  const health = w.actors.map((a) => a.health)
  const spots = new Map(w.actors.map((a): [Actor, Vec3] => [a, [...a.pos]]))
  const events = run(w, 240, () => ({ forward: 1, fire: true, melee: true, slow: true }))
  assert.ok(Math.hypot(ana.pos[0] - from[0], ana.pos[2] - from[2]) > 2)
  assert.ok(ana.pos[1] < from[1], 'a jump ends on the ground')
  assert.ok(w.actors.some((a) => !a.human && dist(a.pos, spots.get(a) ?? a.pos) > 1))
  assert.ok(!events.some(({ type }) => type === 'shot' || type === 'hit' || type === 'death' || type === 'slow'))
  hurt(w, ana, w.actors[0], 500, 'chest', eyeOf(ana), [0, 0, 1], 'blast')
  assert.deepEqual(
    w.actors.map((a) => a.health),
    health,
  )
})

test('everybody can hurt everybody, and the points go to the one who fired', () => {
  const { w, who } = duel('Ana', 'Ben', 'Cleo')
  const [ana, ben, cleo] = who
  stand(ana, [-28, 0, 40])
  stand(ben, [-28, 0, 25])
  stand(cleo, [20, 0, -40])
  ben.health = 1
  const events = run(w, 30, (a) => (a === ana ? { ...aimAt(ana, partAt(ben, 'chest')), fire: w.tick === 1 } : {}))
  assert.equal(ben.alive, false)
  assert.equal(ana.kills, 1)
  assert.ok(personOf(w, ana).points > 0)
  assert.equal(personOf(w, cleo).points, 0)
  assert.ok(events.some((e) => e.type === 'kill' && e.kill.byName === 'Ana' && e.kill.victimName === 'Ben'))
})

const WALK: Partial<Order> = { forward: 1, yaw: 0 }

function walked(gap: number): number {
  const { w, who } = duel('Ana', 'Ben')
  const [ana, ben] = who
  stand(ana, [-28, 0, 30 + gap])
  stand(ben, [-28, 0, 30])
  const me = personOf(w, ana)
  Object.assign(me, { slow: 1, slowing: true, charge: 1 })
  run(w, 60, (a) => (a === ben ? WALK : {}))
  return Math.abs(ben.pos[2] - 30)
}

test('held time slows only those near whoever holds it', () => {
  const near = walked(5)
  const far = walked(BUBBLE + 12)
  assert.ok(near < far * 0.55, `${near} m near, ${far} m far away`)
})

test('the one who holds time walks as fast as ever, and their hold runs out', () => {
  const { w, who } = duel('Ana')
  stand(who[0], [-28, 0, 40])
  const free = duel('Ben')
  stand(free.who[0], [-28, 0, 40])
  const me = personOf(w, who[0])
  me.charge = 1
  run(w, 90, (a) => ({ ...WALK, slow: a === who[0] && w.tick === 1 }))
  run(free.w, 90, () => WALK)
  assert.ok(me.slow > 0.9)
  assert.ok(Math.abs(who[0].pos[2] - free.who[0].pos[2]) < 0.01)
  run(w, 60 * 4)
  assert.equal(me.slowing, false)
})

test('a shot aimed at where the target was seen hits it, up to a quarter of a second late', () => {
  const shoot = (late: number): boolean => {
    const { w, who } = duel('Ana', 'Ben')
    const [ana, ben] = who
    stand(ana, [-28, 0, 40])
    stand(ben, [-28, 0, 25])
    ben.grounded = true
    const seen: Vec3[] = []
    for (let i = 0; i < 40; i++) {
      stand(ben, [-28 + i * 0.1, 0, 25])
      seen.push(partAt(ben, 'chest'))
      const at = seen[Math.max(0, seen.length - 1 - late)]
      const fire = i === 39
      stepArena(w, (a) =>
        a === ana ? [{ ...idle(), ...aimAt(ana, at), slot: 1, aim: true, fire, view: w.tick - late }] : [],
      )
    }
    for (let i = 0; i < 12; i++) {
      stand(ben, [-28 + (40 + i) * 0.1, 0, 25])
      run(w, 1)
    }
    return ben.health < ben.maxHealth
  }
  assert.equal(shoot(0), true)
  assert.equal(shoot(10), true)
  assert.equal(shoot(FARTHEST), true)
  assert.equal(shoot(FARTHEST + 15), false)
})

test('the same seed and the same orders give the same match', () => {
  const play = (): string => {
    const w = createArena(ground, 9)
    enter(w, 'Ana', 1)
    const events = run(w, 600, (a) => ({ forward: 1, yaw: w.tick / 90, fire: w.tick % 20 < 3, pitch: a.pitch }))
    return JSON.stringify([w.actors.map((a) => [a.id, a.pos, a.kills]), events.length])
  }
  assert.equal(play(), play())
})

test('nobody comes back facing a wall', () => {
  const town = loadGround()
  const w = createArena(town, 3)
  const places = new Set<string>()
  for (let i = 0; i < 60; i++) {
    const a = enter(w, 'Ana', i)
    const ahead = cast(town.field, eyeOf(a), heading(a.yaw), 60)?.t ?? 60
    assert.ok(ahead > 8, `${ahead} m in front of ${a.pos.join()}`)
    places.add(a.pos.join())
    run(w, 90)
    leave(w, a)
  }
  assert.ok(places.size > 20, `${places.size} places`)
})

test('people are put down away from the others', () => {
  const w = createArena(ground, 3)
  const a = enter(w, 'Ana', 1)
  const nearest = Math.min(...w.actors.filter((o) => o !== a && o.alive).map((o) => dist(o.pos, a.pos)))
  assert.ok(nearest > 12, `${nearest} m`)
})
