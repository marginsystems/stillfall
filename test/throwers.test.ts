import assert from 'node:assert/strict'
import test from 'node:test'
import { DEADLY, FRAGS, handling, HURTS, reaches, SECONDS } from '../src/sim/grenades.ts'
import type { LobId } from '../src/sim/kinds.ts'
import type { Vec3 } from '../src/sim/level.ts'
import { idle } from '../src/sim/player.ts'
import type { Actor, Lob, SimEvent, World } from '../src/sim/types.ts'
import { dist, flat } from '../src/sim/vec.ts'
import { createWorld, deploy, prepare, step, STEP } from '../src/sim/world.ts'
import { yard } from '../src/sim/yard.ts'

const ground = prepare(yard())
const HERE: Vec3 = [-28, 0, 30]

function field(seed: number, foes: number, allies = 0): World {
  const w = createWorld(ground, seed, { allies, foes, cinema: false, bossAt: 999, god: true })
  deploy(w)
  w.player.pos = [...HERE]
  return w
}

const frag = (w: World, pos: Vec3, by: Actor): Lob => ({
  id: w.nextId++,
  kind: 'frag',
  owner: by.id,
  side: by.side,
  pos: [...pos],
  prev: [...pos],
  vel: [0, 0, 0],
  from: [...pos],
  age: 0,
  still: true,
  free: false,
  hung: 0,
})

test('a fighter runs out of the reach of a frag', () => {
  let out = 0
  const spots: Vec3[] = [
    [-28, 0, 24],
    [-26, 0, 20],
    [-30, 0, 22],
    [-24, 0, 26],
  ]
  for (const [i, at] of spots.entries()) {
    const w = field(5 + i, 1)
    const foe = w.actors.find((a) => a.side !== w.player.side)
    assert.ok(foe)
    foe.pos = [...at]
    foe.health = foe.maxHealth = 400
    const t = frag(w, [at[0] + 1.5, 0.06, at[2]], w.player)
    w.lobs.push(t)
    for (let s = 0; s < 2.9 / STEP && w.lobs.includes(t); s++) step(w, idle(0, 0))
    const d = dist(foe.pos, t.pos)
    assert.ok(d > DEADLY, `stayed at ${d.toFixed(1)} m`)
    if (d > HURTS || reaches(w, foe, t.pos) === 0) out++
  }
  assert.ok(out >= 3, `only ${out} of 4 got away unhurt`)
})

test('fighters throw rarely, all three kinds, and never more than they carry', () => {
  const kinds: Record<LobId, number> = { frag: 0, flash: 0, smoke: 0 }
  let own = 0
  const seconds = 60
  const seeds = [1, 2, 3, 4, 5, 6]
  for (const seed of seeds) {
    const w = field(seed, 5, 4)
    const thrown = new Map<number, number>()
    for (let i = 0; i < seconds / STEP; i++) {
      for (const e of step(w, idle(0, 0))) {
        if (e.type === 'kill') {
          thrown.delete(e.kill.victim)
          if (e.kill.cause === 'frag' && e.kill.by === e.kill.victim) own++
        }
        if (e.type !== 'lob' || e.what !== 'throw') continue
        kinds[e.kind]++
        thrown.set(e.id, (thrown.get(e.id) ?? 0) + 1)
        assert.ok((thrown.get(e.id) ?? 0) <= FRAGS + SECONDS)
      }
    }
  }
  const all = kinds.frag + kinds.flash + kinds.smoke
  const each = all / (seeds.length * (seconds / 60) * 9)
  assert.ok(each > 0.1 && each < 1.6, `${each.toFixed(2)} throws per fighter and minute`)
  assert.ok(kinds.frag > 0 && kinds.flash > 0 && kinds.smoke > 0, JSON.stringify(kinds))
  assert.ok(own <= 1, `${own} fighters killed themselves`)
})

test('a fighter stands still to throw and has the gun back afterwards', () => {
  const w = field(3, 1)
  const foe = w.actors.find((a) => a.side !== w.player.side)
  assert.ok(foe)
  foe.brain.target = w.player.id
  foe.brain.lob = { kind: 'smoke', yaw: foe.yaw, pitch: 0.2, age: 0, ready: false }
  const at: Vec3 = [...foe.pos]
  const events: SimEvent[] = []
  for (let i = 0; i < 1.2 / STEP; i++) {
    const before = handling(foe)
    const now = step(w, idle(0, 0))
    events.push(...now)
    if (before && handling(foe)) assert.ok(!now.some((e) => e.type === 'shot' && e.id === foe.id))
    if (foe.brain.lob) assert.ok(flat(foe.pos, at) < 1.2)
  }
  const mine = events.filter((e) => e.type === 'lob' && (e.what === 'ready' || e.what === 'throw') && e.id === foe.id)
  assert.equal(mine.length, 2)
  assert.equal(foe.pouch?.held, null)
  assert.equal(foe.brain.lob, null)
})

test('a fighter does not run from a frag of their own side', () => {
  const w = field(5, 1)
  const foe = w.actors.find((a) => a.side !== w.player.side)
  assert.ok(foe)
  const t = frag(w, [foe.pos[0] + 1.5, 0.06, foe.pos[2]], foe)
  t.owner = -1
  w.lobs.push(t)
  for (let s = 0; s < 2 / STEP; s++) {
    step(w, idle(0, 0))
    assert.equal(foe.brain.dodge, null)
  }
})
