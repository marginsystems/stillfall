import { createArena, enter, ranking, REDEPLOY, stepArena } from '../../src/sim/arena.ts'
import type { Arena, Order } from '../../src/sim/arena.ts'
import { eyeOf, gunOf } from '../../src/sim/body.ts'
import { sees } from '../../src/sim/bots.ts'
import type { CarryId, RifleId } from '../../src/sim/kinds.ts'
import { findPath } from '../../src/sim/nav.ts'
import type { Vec3 } from '../../src/sim/level.ts'
import { rand } from '../../src/sim/random.ts'
import type { Actor, SimEvent } from '../../src/sim/types.ts'
import { copy, dist, dot, flat, heading, norm, sub, wrap, yawOf } from '../../src/sim/vec.ts'
import { LOADOUT, specOf } from '../../src/sim/weapons.ts'
import { STEP } from '../../src/sim/world.ts'
import { createShooter, engage, relax, SKILL_IDS, spot, turnTo } from './shooter.ts'
import type { Shooter } from './shooter.ts'
import { streets } from './stage.ts'
import { note } from './sums.ts'
import type { Report } from './sums.ts'

const MAINS: readonly CarryId[] = [
  'carbine',
  'repeater',
  'carbine',
  'repeater',
  'sniper',
  'carbine',
  'repeater',
  'sniper',
  'pistol',
  'saw',
]
const ARMS: readonly CarryId[] = ['carbine', 'repeater', 'sniper', 'pistol', 'saw', 'tools', 'knife']
const SIGHT = 95
const CALM = 3
const SUDDEN = 0.35
const EARLY = 4

interface Tally {
  minutes: number
  kills: number
  deaths: number
  shots: number
}

interface Seat {
  a: Actor
  s: Shooter
  main: CarryId
  rifle: RifleId
  path: Vec3[]
  plan: number
  look: number
  lost: number
  last: Vec3 | null
  stopped: boolean
  first: number
  fought: number
  born: number
  anchor: Vec3
  stuck: number
  noticed: Set<number>
}

const slotOf = (arm: CarryId): number => LOADOUT.indexOf(arm === 'repeater' ? 'carbine' : arm)
const held = (a: Actor): CarryId => gunOf(a).id as CarryId

function choice(seat: Seat, d: number): number {
  const { a, main, rifle } = seat
  let want = main
  if (main === 'sniper' && d < 11) want = rifle
  if (main === 'saw' && d > 26) want = 'pistol'
  const has = (arm: CarryId): boolean => a.guns[slotOf(arm)].ammo > 0
  if (!has(want)) want = d < 14 && has('pistol') ? 'pistol' : has(want) ? want : main === 'sniper' ? rifle : want
  return slotOf(want)
}

function notice(w: Arena, seat: Seat): void {
  const { a, s } = seat
  const way = heading(a.yaw)
  let best: Actor | undefined
  let near = Infinity
  for (const o of w.actors) {
    if (o === a || !o.alive || o.shield > 1) continue
    const d = dist(o.pos, a.pos)
    const rank = o.id === s.target ? d * 0.6 : d
    if (d > SIGHT || rank >= near) continue
    if (o.id !== s.target && d > 5 && dot(way, norm(sub(o.pos, a.pos))) < 0.64) continue
    if (!sees(w, a, o)) continue
    near = rank
    best = o
  }
  if (!best) {
    seat.lost += 0.1
    return
  }
  seat.lost = 0
  seat.last = copy(best.pos)
  seat.noticed.add(best.id)
  if (best.id === s.target) return
  spot(s, best, near)
  seat.stopped = near > 16 && rand(s) < s.skill.stops
  const mood = rand(s)
  s.gait = near < 20 && mood < 0.12 ? 'jump' : near > 12 && mood > 0.85 ? 'crouch' : 'walk'
}

function wander(w: Arena, seat: Seat): void {
  const { a, s } = seat
  const c = s.c
  relax(s)
  seat.plan -= STEP
  if (seat.plan <= 0 || !seat.path.length) {
    seat.plan = 3
    const foes = w.actors.filter((o) => o !== a && o.alive)
    const near = foes.sort((x, y) => dist(x.pos, a.pos) - dist(y.pos, a.pos))[rand(s) < 0.6 ? 0 : 1]
    const goal = seat.last ?? near?.pos
    seat.last = null
    if (goal) seat.path = findPath(w.nav, a.pos, goal)
  }
  while (seat.path.length && flat(seat.path[0], a.pos) < 0.6) seat.path.shift()
  const g = gunOf(a)
  const main = slotOf(seat.main === 'sniper' && rand(s) < 0.002 ? seat.rifle : seat.main)
  if (a.slot !== main && a.reload < 0 && a.draw >= 1) c.slot = main
  if (g.ammo < specOf(a, g.id).mag * 0.45 && g.reserve > 0) c.reload = true
  if (!seat.path.length) return
  const to = sub(seat.path[0], a.pos)
  const yaw = yawOf(to)
  turnTo(s, yaw, 0)
  const off = wrap(yaw - c.yaw)
  c.forward = Math.cos(off)
  c.right = -Math.sin(off)
  c.sprint = Math.abs(off) < 0.5
  seat.stuck += STEP
  if (seat.stuck < 1.5) return
  if (flat(seat.anchor, a.pos) < 0.8) {
    c.jump = true
    seat.plan = 0
  }
  seat.stuck = 0
  seat.anchor = copy(a.pos)
}

function order(w: Arena, seat: Seat): readonly Order[] {
  const { a, s } = seat
  const give = (): readonly Order[] => [{ ...s.c, view: w.tick }]
  if (!a.alive) {
    relax(s)
    s.c.jump = a.deadFor > REDEPLOY && w.tick % 8 === 0
    s.c.yaw = a.yaw
    s.c.pitch = 0
    s.target = -1
    seat.path = []
    seat.last = null
    return give()
  }
  seat.look -= STEP
  if (seat.look <= 0) {
    seat.look = 0.1
    notice(w, seat)
  }
  const t = w.actors.find((o) => o.id === s.target && o.alive)
  if (!t || seat.lost > 0.35) {
    s.target = -1
    wander(w, seat)
    return give()
  }
  const d = dist(eyeOf(a), eyeOf(t))
  engage(s, a, t, seat.lost === 0, seat.stopped || (held(a) === 'sniper' && a.aim > 0.3))
  const slot = choice(seat, d)
  if (slot !== a.slot && a.draw >= 1) s.c.slot = slot
  if (d < 2 && s.wait <= 0 && a.strike < 0) s.c.melee = true
  return give()
}

export function playRound(seed: number, r: Report): void {
  const w = createArena(streets(), seed)
  w.actors = []
  const seats = MAINS.map((main, i): Seat => {
    const rifle: RifleId = main === 'repeater' || (main !== 'carbine' && (seed + i) % 2 === 0) ? 'repeater' : 'carbine'
    const skill = SKILL_IDS[(i + seed) % SKILL_IDS.length]
    const a = enter(w, `${skill} ${main}`, seed * 31 + i, { outfit: {}, rifle })
    const none = {
      path: [],
      plan: 0,
      look: i * 0.01,
      lost: 0,
      last: null,
      stopped: false,
      first: -1,
      fought: 0,
      born: 0,
    }
    return {
      a,
      s: createShooter(seed * 101 + i, skill, 'walk'),
      main,
      rifle,
      ...none,
      anchor: copy(a.pos),
      stuck: 0,
      noticed: new Set(),
    }
  })
  const of = new Map(seats.map((seat) => [seat.a, seat]))
  const by = (id: number): Seat | undefined => seats.find(({ a }) => a.id === id)
  const blank = (): Tally => ({ minutes: 0, kills: 0, deaths: 0, shots: 0 })
  const tally = Object.fromEntries(ARMS.map((arm) => [arm, blank()])) as Record<CarryId, Tally>
  let leader = -1
  let changes = 0
  const touched = (seat: Seat | undefined): void => {
    if (!seat) return
    const gap = w.clock - seat.fought
    if (seat.first < 0 || gap > CALM) {
      note(r, 'round/seconds between fights', gap)
      seat.first = w.clock
    }
    seat.fought = w.clock
  }
  const read = (e: SimEvent): void => {
    if (e.type === 'shot' || e.type === 'throw') {
      const who = by(e.id)
      if (who) tally[held(who.a)].shots++
    } else if (e.type === 'hit' && e.by !== e.id) {
      touched(by(e.by))
      touched(by(e.id))
      const who = by(e.by)
      if (who) note(r, 'round/headshots', e.part === 'head' ? 1 : 0)
    } else if (e.type === 'spawn') {
      const who = by(e.id)
      if (!who) return
      who.noticed.clear()
      who.fought = w.clock
      who.first = -1
      who.born = w.clock
    } else if (e.type === 'kill') {
      const killer = by(e.kill.by)
      const victim = by(e.kill.victim)
      if (!killer || !victim || killer === victim) return
      const arm = e.kill.cause
      if (arm in tally) {
        tally[arm as CarryId].kills++
        note(r, `held/${arm}/distance`, e.kill.distance)
      }
      tally[held(victim.a)].deaths++
      note(r, 'round/seconds from first hit to death', w.clock - victim.first)
      const blind = !victim.noticed.has(killer.a.id)
      note(r, 'round/deaths without a chance', blind && w.clock - victim.first < SUDDEN ? 1 : 0)
      note(r, 'round/killer never seen', blind ? 1 : 0)
      note(r, 'round/deaths within four seconds of returning', w.clock - victim.born < EARLY ? 1 : 0)
      const [first, second] = ranking(w)
      if (first.kills > second.kills && first.id !== leader) {
        if (leader >= 0) changes++
        leader = first.id
      }
    }
  }
  while (!w.over) {
    const events = stepArena(w, (a) => {
      const seat = of.get(a)
      return seat ? order(w, seat) : []
    })
    events.forEach(read)
    for (const { a } of seats) {
      if (a.alive) tally[held(a)].minutes += STEP / 60
    }
  }
  const kills = ranking(w).map((a) => a.kills)
  const all = kills.reduce((sum, k) => sum + k, 0)
  for (const [arm, { minutes, ...counts }] of Object.entries(tally)) {
    if (all) note(r, `share/${arm}`, counts.kills / all)
    if (minutes < 0.25) continue
    for (const [what, n] of Object.entries(counts)) note(r, `held/${arm}/${what} a minute`, n / minutes)
  }
  note(r, 'round/length', w.clock)
  note(r, 'round/kills', all)
  note(r, 'round/lead changes', changes)
  note(r, 'round/kills of the winner', kills[0])
  note(r, 'round/kills of the last', kills[kills.length - 1])
  note(r, 'round/last has three kills', kills[kills.length - 1] >= 3 ? 1 : 0)
  note(r, 'round/gap first to second', kills[0] - kills[1])
  for (const { a, main } of seats) {
    const skill = a.name.split(' ')[0]
    note(r, `player/${skill}/kills`, a.kills)
    note(r, `player/${skill}/deaths`, a.deaths)
    note(r, `main/${main}/kills`, a.kills)
    note(r, `main/${main}/deaths`, a.deaths)
  }
}
