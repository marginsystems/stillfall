import type { LookId } from '../sim/cast.ts'
import { eyeOf, partAt } from '../sim/body.ts'
import { createBrain } from '../sim/bots.ts'
import { cast } from '../sim/collide.ts'
import { stepThrown } from '../sim/gadgets.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { createPerson } from '../sim/person.ts'
import type { Actor, Bullet, Kill, SimEvent, Stance, Thrown, World } from '../sim/types.ts'
import { add, clamp, copy, dist, lerp3, norm, scale, sub } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import { actor, createWorld, STEP } from '../sim/world.ts'
import type { Ground } from '../sim/world.ts'
import type { Fresh } from '../net/news.ts'
import type { Fighter, Scene } from '../net/scene.ts'
import { bodyOf } from '../net/tape.ts'
import type { Reel } from '../net/tape.ts'
import { planFlight, roundAt } from '../view/flight.ts'
import type { Flight, Glimpse, Moments } from '../view/flight.ts'
import { deedOf, hitsIn, momentsOf, shotOf, shotsIn, stanceOf, timeOf, wayBack } from './deed.ts'

const TICKS = 60
export const AGAIN = 1e6
const ROUNDS = 2e6
const HERO = 4e6
const REACH = 140
const TRACK = 300
const CLEAR = 1.3
const EASES = 12

type Shot = Extract<SimEvent, { type: 'shot' }>
type Throw = Extract<SimEvent, { type: 'throw' }>

interface Flying {
  shot: Shot
  tick: number
  reach: number
  wall: ReturnType<typeof cast>
}

interface Tossed {
  tick: number
  event: Throw
}

interface Toss {
  tick: number
  track: Thrown[]
}

interface Ending {
  body: number
  tick: number
}

export interface Leaving {
  pos: Vec3
  drift: Vec3
  ahead: Vec3
}

export interface Joints {
  joint: (id: number, part: Part) => Vec3 | null
  muzzle: (id: number) => Vec3 | null
}

export interface Showing extends Glimpse {
  settled: number
  focus: number
  struck: boolean
}

export interface Moment {
  events: SimEvent[]
  risen: number[]
  showing: Showing
}

export interface Killcam {
  readonly world: World
  readonly kill: Kill
  readonly flight: Flight
  readonly moments: Moments
  readonly own: number
  tape(s: number): number
  step(dt: number, joints: Joints): Moment
}

interface Casting {
  ground: Ground
  reel: Reel
  kill: Kill
  shown: number
  leaving: Leaving
  since: number
  look: (id: number) => LookId | null
}

const barrels = (w: World, { hazards }: Scene): void =>
  hazards.forEach((whole, i) => (w.hazards[i].health = whole ? 40 : 0))

function double(f: Fighter): Actor {
  const a = actor({ nextId: 0 }, '', 1, f.sharp ? 'marksman' : 'rifleman', f.human)
  a.brain = createBrain(0)
  a.side = f.id
  if (f.human) a.person = createPerson(1)
  return a
}

type Crowd = (by: number, tick: number) => Actor[]

function crowdOf(reel: Reel, late: number): Crowd {
  const doubles = new Map<number, Actor>()
  return (by, tick) => {
    const seen = by === reel.fall.kill.by ? tick - late : tick
    return reel.at(seen).fighters.flatMap(({ id }) => {
      const f = id === by ? null : reel.stand(id, seen)
      if (!f) return []
      const a = doubles.get(id) ?? double(f)
      doubles.set(id, a)
      return [
        Object.assign(a, {
          id,
          alive: true,
          pos: f.pos,
          prev: f.pos,
          yaw: f.yaw,
          crouch: f.crouch,
          low: f.low,
          vel: f.vel,
        }),
      ]
    })
  }
}

function track(ground: Ground, reel: Reel, { tick, event: e }: Tossed, news: readonly Fresh[], crowd: Crowd): Toss {
  const w = createWorld(ground, 1, { allies: 0, foes: 0, mirror: true })
  const thrower = reel.stand(e.id, tick)
  const eye = thrower ? eyeOf(stanceOf(thrower)) : e.at
  const hand = sub(e.at, eye)
  const t: Thrown = {
    id: ROUNDS + e.thrown,
    kind: e.kind,
    variant: e.variant,
    owner: -1,
    team: 1,
    side: e.id,
    pos: copy(eye),
    prev: copy(eye),
    vel: copy(e.vel ?? e.dir),
    from: copy(e.at),
    age: 0,
    bounces: 0,
    pierce: WEAPONS[e.kind].pierce,
    struck: [],
    live: true,
    rest: 0,
    slowed: false,
    glass: false,
  }
  w.thrown = [t]
  const now = (i: number): Thrown => ({ ...t, pos: add(t.pos, hand, Math.max(0, 1 - i / EASES)), vel: copy(t.vel) })
  const places = [now(0)]
  const length = Math.min(TRACK, Math.ceil(reel.last - tick) + 2)
  for (let i = 1; i <= length; i++) {
    w.actors = crowd(e.id, tick + i)
    barrels(w, reel.at(tick + i))
    stepThrown(w, STEP)
    for (const { tick: at, event: n } of news)
      if (at === tick + i && n.type === 'clank' && n.thrown === e.thrown && n.vel)
        Object.assign(t, { pos: copy(n.at), vel: copy(n.vel), live: n.live ?? false })
    places.push(now(i))
  }
  return { tick, track: places }
}

function roundOf({ weapon, at, dir }: Pick<Shot, 'weapon' | 'at' | 'dir'>, id: number, gone: number): Bullet {
  const { speed } = WEAPONS[weapon]
  const pos = add(at, dir, gone)
  return {
    id,
    owner: -1,
    team: 1,
    side: -1,
    weapon,
    pos,
    prev: pos,
    vel: scale(dir, speed),
    from: copy(at),
    age: gone / speed,
    travelled: gone,
    pierce: 0,
    passed: -1,
    glass: false,
    scoped: false,
    slowed: false,
    hero: false,
    whizzed: true,
    dead: false,
  }
}

function stopsOf(news: readonly Fresh[]): Map<number, number> {
  const shots = shotsIn(news)
  const out = new Map<number, number>()
  for (const hit of hitsIn(news)) {
    const shot = shotOf(shots, hit)?.event
    if (shot && !WEAPONS[shot.weapon].pierce) out.set(shot.bullet, dist(shot.at, hit.event.at))
  }
  return out
}

function endingsOf(reel: Reel, news: readonly Fresh[]): Map<number, Ending> {
  const out = new Map<number, Ending>()
  for (const { tick, event: e } of news) {
    if (e.type !== 'death') continue
    const f = reel.stand(e.id, tick - 1) ?? reel.stand(e.id, tick - 3)
    if (f) out.set(bodyOf(f), { body: bodyOf(f), tick })
  }
  return out
}

export function* prepareKillcam({
  ground,
  reel,
  kill,
  shown,
  leaving,
  since,
  look,
}: Casting): Generator<undefined, Killcam | null> {
  const found = deedOf(reel)
  if (!found) return null
  const deed = found
  const { me, fall } = reel
  const { by } = fall.kill
  const moments = momentsOf(deed, since)
  const tape = timeOf(reel, deed, moments, shown)

  const stand = (id: number, tick: number, s: number): Fighter | null => {
    if (id === by) return reel.stand(id, tick)
    const seen = tick - deed.late * clamp((s - moments.start) / (moments.arrive - moments.start), 0, 1)
    if (id !== me) return reel.stand(id, seen)
    for (let back = 1; back < 6; back++) {
      const f = reel.stand(id, Math.min(seen, fall.tick - back))
      if (f) return f
    }
    return null
  }
  const home = stand(me, deed.hit, moments.hit)
  const origin = reel.stand(by, deed.release.tick)
  if (!home || !origin) return null
  const victimAt = (s: number): Stance => stanceOf(stand(me, tape(s), s) ?? home)
  yield
  const flight = yield* planFlight({
    field: ground.field,
    moments,
    from: leaving.pos,
    drift: leaving.drift,
    ahead: leaving.ahead,
    killer: (s) => stanceOf(reel.stand(by, tape(s)) ?? origin),
    victim: victimAt,
    part: deed.part,
    follow: deed.follow,
  })

  yield
  const w = createWorld(ground, 1, { allies: 0, foes: 0, mirror: true, free: true })
  Object.assign(w.player, { life: 1, alive: false, id: -99 })
  const news = reel.news(-1, Infinity)
  const endings = endingsOf(reel, news)
  const shots: Flying[] = []
  const tosses: Toss[] = []
  const stops = stopsOf(news)
  const crowd = crowdOf(reel, deed.late)
  for (const { tick, event: e } of news) {
    if (tick < tape(moments.arrive) - TRACK) continue
    if (e.type === 'throw') {
      tosses.push(track(ground, reel, { tick, event: e }, news, crowd))
      yield
    }
    if (e.type !== 'shot' || (deed.follow && e.bullet === deed.release.bullet)) continue
    const ends = stops.get(e.bullet)
    const wall = ends === undefined ? cast(ground.field, e.at, e.dir, REACH) : null
    shots.push({ shot: e, tick, wall, reach: ends ?? wall?.t ?? REACH })
    if (shots.length % 12 === 0) yield
  }

  const company = new Map<number, Actor>()
  const nameOf = (f: Fighter): number => bodyOf(f) + (f.id === me || endings.has(bodyOf(f)) ? AGAIN : 0)
  const own = nameOf(home)
  const idAt = (id: number): number => company.get(id)?.id ?? -1
  let s = moments.start
  let now = shown
  let begun = false
  let struck = false
  let fired: Vec3 | null = null
  let clear = false

  function play(f: Fighter, back: boolean): Actor {
    let a = company.get(f.id)
    if (!a) {
      a = double(f)
      a.look = look(f.id)
      company.set(f.id, a)
    }
    Object.assign(a, {
      id: nameOf(f),
      life: f.life + 1,
      alive: true,
      pos: f.pos,
      prev: f.pos,
      vel: wayBack(f.vel, back),
      yaw: f.yaw,
      prevYaw: f.yaw,
      pitch: f.pitch,
      crouch: f.crouch,
      low: f.low,
      aim: f.aim,
      sprint: f.sprint && !back ? 1 : 0,
      reload: f.reload,
      strike: f.strike,
      blow: f.blow,
      guns: [{ id: f.weapon, ammo: 1, reserve: 0 }],
    })
    if (a.person) a.person.slow = f.slow
    return a
  }

  function inside(f: Fighter): boolean {
    clear ||= s > moments.start + 0.1 && dist(flight.at(s).pos, partAt(stanceOf(f), 'chest')) > CLEAR
    return !clear
  }

  function people(before: number): void {
    const back = now < before
    w.actors = [w.player]
    for (const { id } of reel.at(now).fighters) {
      const f = stand(id, now, s)
      const end = f && id !== me ? endings.get(bodyOf(f)) : undefined
      const falls = end && !back && before < end.tick
      if (!f || (id === me ? struck || inside(f) : end && now >= end.tick && !falls)) continue
      const a = play(f, back)
      if (end && now >= end.tick) a.alive = false
      w.actors.push(a)
    }
  }

  function flying(): void {
    w.bullets = shots.flatMap(({ shot, tick, reach }) => {
      const gone = ((now - tick) / TICKS) * WEAPONS[shot.weapon].speed
      return gone < 0 || gone > reach ? [] : [roundOf(shot, ROUNDS + shot.bullet, gone)]
    })
    w.thrown = tosses.flatMap(({ tick, track: places }) => {
      const i = Math.floor(now - tick)
      if (i < 0 || i >= places.length - 1) return []
      const pos = lerp3(places[i].pos, places[i + 1].pos, now - tick - i)
      return [{ ...places[i], pos, prev: pos }]
    })
  }

  function retell(e: SimEvent): SimEvent[] {
    switch (e.type) {
      case 'shot': {
        const hero = deed.follow && e.bullet === deed.release.bullet
        return [{ ...e, id: idAt(e.id), bullet: hero ? HERO : ROUNDS + e.bullet }]
      }
      case 'throw':
      case 'strike':
      case 'cut':
        return [{ ...e, id: idAt(e.id) }]
      case 'hit': {
        if (e.id === me && e.killed) return []
        const normal = scale(e.dir, -1)
        const power = clamp(e.damage / 50, 0.6, 2.5)
        const hit: SimEvent = { ...e, id: idAt(e.id), by: idAt(e.by) }
        return e.blade ? [hit] : [hit, { type: 'impact', at: e.at, dir: e.dir, normal, surface: 'flesh', power }]
      }
      case 'death':
        return e.id === me ? [] : [{ ...e, id: idAt(e.id) }]
      case 'shatter':
      case 'explode':
      case 'clank':
      case 'clash':
        return [e]
      default:
        return []
    }
  }

  function blow({ joint }: Joints): SimEvent[] {
    const { part, dir } = deed
    const at = joint(own, part) ?? partAt(victimAt(s), part)
    const body = company.get(me)
    if (body) body.alive = false
    const told = news.flatMap(({ event: e }) => (e.type === 'death' && e.id === me ? [e.force] : []))
    const power = kill.head ? 2.2 : 1.6
    const fallen: SimEvent = {
      type: 'death',
      id: own,
      part,
      dir,
      force: told.at(-1) ?? 1,
      cause: kill.cause,
      filmed: false,
      through: false,
    }
    if (!deed.gun) return [fallen]
    return [{ type: 'impact', at, dir, normal: scale(dir, -1), surface: 'flesh', power }, fallen]
  }

  function hero({ joint, muzzle }: Joints): number | null {
    if (!deed.follow || !deed.gun || s < moments.shot || struck) return null
    fired ??= muzzle(idAt(by)) ?? deed.release.at
    const way = sub(joint(own, deed.part) ?? partAt(victimAt(s), deed.part), fired)
    const length = Math.hypot(...way)
    const round = roundOf({ weapon: deed.gun, at: fired, dir: norm(way) }, HERO, length * roundAt(s, moments))
    w.bullets.push({ ...round, hero: true })
    return dist(round.pos, flight.at(s).pos)
  }

  function rounds(before: number): SimEvent[] {
    return shots.flatMap(({ shot, tick, reach, wall }) => {
      const { speed, damage } = WEAPONS[shot.weapon]
      const at = tick + (reach / speed) * TICKS
      if (!wall || at <= before || at > now) return []
      const { normal, surface } = wall
      const { dir } = shot
      return [{ type: 'impact', at: add(shot.at, dir, reach), normal, dir, surface, power: damage / 40 }]
    })
  }

  return {
    world: w,
    kill,
    flight,
    moments,
    own,
    tape,
    step(dt, joints) {
      const before = now
      s += dt
      now = tape(s)
      const back = now < before
      const events: SimEvent[] = []
      const risen = [...endings.values()]
        .filter((e) => now < e.tick && (before >= e.tick || !begun))
        .map(({ body }) => body)
      begun = true
      const hits = !struck && s >= moments.hit
      people(before)
      flying()
      const ahead = hero(joints)
      const scene = reel.at(now)
      w.panes = scene.panes.map((whole) => (whole ? 0 : 1))
      barrels(w, scene)
      if (!back) {
        for (const { event } of reel.news(before, now)) events.push(...retell(event))
        events.push(...rounds(before))
      }
      if (hits) {
        struck = true
        events.push(...blow(joints))
      }
      w.scale = dt > 0 ? ((now - before) * STEP) / dt : 0
      w.slow = clamp((s - moments.arrive) / 0.9, 0, 1)
      const glimpse = flight.at(s)
      return {
        events,
        risen,
        showing: {
          ...glimpse,
          settled: clamp((s - moments.start) / 0.55, 0, 1),
          focus: ahead ?? dist(glimpse.pos, glimpse.at),
          struck,
        },
      }
    },
  }
}
