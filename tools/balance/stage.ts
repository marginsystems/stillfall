import { readFileSync } from 'node:fs'
import { obey } from '../../src/sim/arena.ts'
import { gunOf } from '../../src/sim/body.ts'
import { stepBullets } from '../../src/sim/combat.ts'
import type { Outfit } from '../../src/sim/fittings.ts'
import { stepThrown } from '../../src/sim/gadgets.ts'
import type { CarryId } from '../../src/sim/kinds.ts'
import type { Level } from '../../src/sim/level.ts'
import { parseLevel } from '../../src/sim/parse.ts'
import { remember } from '../../src/sim/past.ts'
import { armsOf, createPerson, dress } from '../../src/sim/person.ts'
import { idle } from '../../src/sim/player.ts'
import { between } from '../../src/sim/random.ts'
import type { Actor, SimEvent, World } from '../../src/sim/types.ts'
import { pitchOf, yawOf } from '../../src/sim/vec.ts'
import { specOf } from '../../src/sim/weapons.ts'
import { actor, createWorld, place, prepare, STEP } from '../../src/sim/world.ts'
import type { Ground } from '../../src/sim/world.ts'
import { createShooter, engage, spot, steadyArm } from './shooter.ts'
import type { Gait, Shooter, SkillId } from './shooter.ts'

export interface Arm {
  id: CarryId
  outfit?: Outfit
}

export interface Side {
  arm: Arm
  gait: Gait
  skill: SkillId
}

const plain = (): Level => ({
  half: 40,
  sun: [0, 1, 0],
  solids: [],
  panes: [],
  hazards: [],
  rooms: [],
  spawns: [],
  spots: [],
  puddles: [],
  lamps: [],
  opening: { at: [0, 0, 30], yaw: 0, team: 0 },
  boss: { at: [0, 0, -30], yaw: Math.PI, team: 1 },
})

let flat: Ground | undefined
let town: Ground | undefined
export const field = (): Ground => (flat ??= prepare(plain()))
export const streets = (): Ground =>
  (town ??= prepare(parseLevel(JSON.parse(readFileSync('public/world/level.json', 'utf8')))))

export const RULES = { allies: 0, foes: 0, goal: 999, length: 999, bossAt: 999, cinema: false, free: true }

export function stand(w: World, side: Side, seed: number, z: number): { a: Actor; s: Shooter } {
  const a = actor(w, side.arm.id, 1, 'rifleman', true)
  a.side = a.id
  a.person = createPerson(seed)
  dress(a, side.arm.outfit ?? {}, side.arm.id === 'repeater' ? 'repeater' : 'carbine')
  const s = createShooter(seed * 7 + 13, side.skill, side.gait)
  const yaw = (z > 0 ? 0 : Math.PI) + between(s, -0.35, 0.35)
  place(w, a, { at: [0, 0, z], yaw, team: 1 })
  a.slot = armsOf(a).indexOf(side.arm.id)
  a.draw = 1
  a.shield = a.cool = 0
  a.crouch = side.gait === 'crouch' ? 1 : 0
  s.c.yaw = yaw
  s.strafeFor = between(s, 0, 0.6)
  s.strafe = between(s, -1, 1) < 0 ? -1 : 1
  w.actors.push(a)
  return { a, s }
}

export interface Bout {
  winner: number
  both: boolean
  seconds: number
  first: number
  shots: [number, number]
  hits: [number, number]
}

export function bout(seed: number, away: number, sides: readonly [Side, Side], armed: boolean, most = 8): Bout {
  const w = createWorld(field(), seed, RULES)
  w.actors = []
  const pair = sides.map((side, i) => stand(w, side, seed * 2 + i + 1, (i ? -1 : 1) * (away / 2)))
  const at = (id: number): number => pair.findIndex(({ a }) => a.id === id)
  pair.forEach(({ s }, i) => spot(s, pair[1 - i].a, away))
  const out: Bout = { winner: -1, both: false, seconds: most, first: most, shots: [0, 0], hits: [0, 0] }
  const read = (events: readonly SimEvent[], now: number): void => {
    for (const e of events) {
      if (e.type === 'shot' || e.type === 'throw' || e.type === 'strike') {
        const i = at(e.id)
        out.shots[i]++
        if (i === 0) out.first = Math.min(out.first, now)
      } else if (e.type === 'hit' && e.by !== e.id) out.hits[at(e.by)]++
    }
  }
  for (let i = 0; i * STEP < most; i++) {
    w.tick++
    w.real += STEP
    pair.forEach(({ a, s }, k) => {
      if (!a.alive) return
      engage(s, a, pair[1 - k].a, k === 0 || armed, armed && steadyArm(gunOf(a).id) && a.aim > 0.3)
      obey(w, a, s.c)
    })
    remember(w)
    stepBullets(w, STEP)
    stepThrown(w, STEP)
    read(w.events, i * STEP)
    w.events = []
    const standing = pair.filter(({ a }) => a.alive)
    if (standing.length === 2) continue
    out.both = standing.length === 0
    out.winner = standing.length ? pair.indexOf(standing[0]) : -1
    out.seconds = i * STEP
    break
  }
  return out
}

export interface Spray {
  up: number
  aside: number
}

export function spray(arm: Arm, shots: number, away: number): Spray {
  const w = createWorld(field(), 5, { ...RULES, steady: true })
  w.actors = []
  const { a } = stand(w, { arm, gait: 'stand', skill: 'sharp' }, 1, 0)
  const out: Spray = { up: 0, aside: 0 }
  const c = { ...idle(), aim: true }
  const { auto } = specOf(a, gunOf(a).id)
  for (let i = 0, fired = 0; fired < shots && i < 600; i++) {
    a.bloom = 0
    obey(w, a, { ...c, fire: a.aim >= 1 && (auto || i % 2 === 0) })
    const shot = w.events.find((e) => e.type === 'shot')
    w.events = []
    w.bullets = []
    if (!shot) continue
    fired++
    out.up = Math.tan(pitchOf(shot.dir)) * away * 100
    out.aside = -Math.tan(yawOf(shot.dir) - a.yaw) * away * 100
  }
  return out
}
