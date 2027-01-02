import { AWARDS, chainAward, FAR } from './awards.ts'
import type { AwardId } from './awards.ts'
import { eyeOf, GRAVITY, gunOf, muzzleOf, partAt, rayBody } from './body.ts'
import { roundRate } from './bubble.ts'
import { STREAK } from './fullstop.ts'
import { behind, CARRY, crossing, legShare, legTime, lineUp, screened } from './collateral.ts'
import { cast, clear, rayCylinder, rayPane } from './collide.ts'
import { isBlade, isGadget } from './kinds.ts'
import type { ArmId, Part } from './kinds.ts'
import type { Vec3 } from './level.ts'
import { asSeen, lateOf } from './past.ts'
import { personOf } from './person.ts'
import { between, rand } from './random.ts'
import type { Seeded } from './random.ts'
import type { Actor, Bullet, Cause, Cinema, Kill, World } from './types.ts'
import { add, clamp, copy, dist, dot, len, lerp3, norm, scale, sub, up } from './vec.ts'
import { carried, PART_SCALE, specOf, WEAPONS } from './weapons.ts'
import { blastWolves, hitWolf, rayWolf } from './wolves.ts'

export const actorById = (w: World, id: number): Actor | undefined => w.actors.find((a) => a.id === id)

export function award(w: World, a: Actor, points: number, id: AwardId, more = ''): void {
  personOf(w, a).points += points
  w.events.push({ type: 'score', id: a.id, points, label: AWARDS[id].title + more, award: id })
}

export function damageOf(
  w: World,
  b: Bullet,
  by: Actor | undefined,
  victim: Actor,
  part: Part,
  away = b.travelled,
): number {
  const spec = specOf(by, b.weapon)
  const base = spec.damage * carried(spec, away)
  if (victim.kind === 'warden') {
    const k = part === 'pack' ? 3 : part === 'head' ? 1.3 : 0.45
    return base * k * (by?.human ? 1 : 0.25)
  }
  let dmg = base * PART_SCALE[part]
  if (by?.human && b.weapon === 'sniper' && b.felled?.length) return Math.max(dmg, 130)
  if (by?.human) return b.weapon === 'sniper' && (part === 'chest' || part === 'gut') ? Math.max(dmg, 130) : dmg
  if (victim.human) {
    dmg = b.weapon === 'sniper' ? 38 : b.weapon === 'heavy' ? 6 : 9
    return dmg * (part === 'head' ? 1.3 : 1)
  }
  return b.weapon === 'sniper' ? 80 : b.weapon === 'heavy' ? 14 : 22 * Math.min(1.5, PART_SCALE[part])
}

export function scatter(s: Seeded, dir: Vec3, spread: number): Vec3 {
  if (spread <= 0) return dir
  const a = rand(s) * Math.PI * 2
  const r = Math.sqrt(rand(s)) * spread
  const side = norm([dir[2], 0, -dir[0]])
  const lift: Vec3 = [
    side[1] * dir[2] - side[2] * dir[1],
    side[2] * dir[0] - side[0] * dir[2],
    side[0] * dir[1] - side[1] * dir[0],
  ]
  return norm(add(add(dir, side, Math.cos(a) * r), lift, Math.sin(a) * r))
}

export function launch(w: World, a: Actor, dir: Vec3, spread: number): Bullet {
  const gun = gunOf(a)
  if (isGadget(gun.id) || isBlade(gun.id)) throw Error(`${gun.id} fires no rounds`)
  const spec = specOf(a, gun.id)
  const me = personOf(w, a)
  const d = scatter(me, dir, spread)
  const eye = eyeOf(a)
  const muzzle = muzzleOf(a)
  const from = !a.human && clear(w.field, eye, muzzle) ? muzzle : eye
  const b: Bullet = {
    id: w.nextId++,
    owner: a.id,
    team: a.team,
    side: a.side,
    weapon: gun.id,
    pos: copy(from),
    prev: copy(from),
    vel: scale(d, spec.speed),
    from: muzzle,
    age: 0,
    travelled: 0,
    pierce: a.human && gun.id === 'sniper' ? CARRY : spec.pierce,
    passed: -1,
    glass: false,
    scoped: a.aim > 0.8,
    slowed: a.human && me.slowing,
    hero: false,
    whizzed: false,
    dead: false,
    late: a.human ? me.late : undefined,
    born: w.tick,
  }
  gun.ammo--
  w.bullets.push(b)
  const { quiet } = spec
  w.events.push({ type: 'shot', id: a.id, weapon: gun.id, at: muzzle, dir: d, bullet: b.id, ...(quiet && { quiet }) })
  if (a.human) {
    me.stats.shots++
    consider(w, b)
    if (!quiet) hear(w, a)
  }
  return b
}

export function hear(w: World, a: Actor): void {
  if (w.rules.mirror) return
  for (const o of w.actors) {
    if (o.human || !o.alive || o.side === a.side || o.brain.target >= 0) continue
    if (dist(o.pos, a.pos) < 35 && rand(w) < 0.5) alert(o, a)
  }
}

function alert(o: Actor, a: Actor): void {
  if (o.human || !o.alive) return
  const br = o.brain
  if (br.target >= 0 && br.seen < 1.5) return
  br.last = copy(a.pos)
  if (br.mode === 'roam' || br.mode === 'hold') {
    br.mode = 'hunt'
    br.path = []
    br.stay = 8
    br.repath = 0
  }
}

interface Trace {
  victim: Actor | null
  part: Part
  t: number
  glass: boolean
}

function trace(w: World, side: number, o: Vec3, d: Vec3, max: number, slack = 1): Trace {
  const wall = cast(w.field, o, d, max)
  let t = wall ? wall.t : max
  let victim: Actor | null = null
  let part: Part = 'chest'
  for (const a of w.actors) {
    if (!a.alive || a.side === side) continue
    const h = rayBody(a, o, d, t, slack)
    if (h) {
      t = h.t
      victim = a
      part = h.part
    }
  }
  let glass = false
  w.level.panes.forEach((p, i) => {
    if (w.panes[i] === 0 && rayPane(p, o, d, t) >= 0) glass = true
  })
  return { victim, part, t, glass }
}

const pierces = (b: Bullet, v: Actor, part: Part): boolean =>
  b.weapon === 'sniper' && (part === 'head' || (v.kind !== 'warden' && (part === 'chest' || part === 'gut')))

function consider(w: World, b: Bullet): void {
  if (!w.rules.cinema || w.cinema) return
  const d = norm(b.vel)
  const hit = trace(w, b.side, b.pos, d, 250, 1.15)
  const v = hit.victim
  if (!v || rayWolf(w, b.pos, d, hit.t)) return
  const lethal = damageOf(w, b, w.player, v, hit.part, hit.t) >= v.health
  if (!lethal) return
  const ready = w.cinemaAt < 0 || w.real - w.cinemaAt > w.rules.cinemaGap
  const ahead = pierces(b, v, hit.part) && v.shield <= 0 ? lineUp(w, v, hit.part, d) : []
  const pair = ahead.length > 0 && hit.t > 6 && (w.cinemaAt < 0 || w.real - w.cinemaAt > Math.min(6, w.rules.cinemaGap))
  const worthy =
    v.kind === 'warden' ||
    (b.weapon === 'sniper' && hit.t > 18 && (hit.part === 'head' || hit.glass || hit.t > 40 || w.cinemaAt < 0)) ||
    (b.slowed && hit.part === 'head' && hit.t > 8)
  if (!w.forceCinema && !pair && !(ready && worthy)) return
  w.forceCinema = false
  b.hero = true
  w.cinemaAt = w.real
  w.cinema = {
    bullet: b.id,
    target: v.id,
    phase: 'fly',
    t: 0,
    total: clamp(1.3 + hit.t / 60, 1.5, 2.6),
    length: hit.t,
    at: add(b.pos, d, hit.t),
    dir: d,
    from: copy(b.pos),
    part: hit.part,
    through: pierces(b, v, hit.part),
  }
  if (ahead.length) Object.assign(w.cinema, { ahead, passed: [], range: hit.t })
  w.events.push({ type: 'cinema', on: true })
}

export function endCinema(w: World): void {
  if (!w.cinema) return
  w.cinema = null
  w.cinemaAt = w.real
  w.player.shield = Math.max(w.player.shield, 0.6)
  w.events.push({ type: 'cinema', on: false })
}

const FLINCH = 1
const SHOVE: Partial<Record<Cause, number>> = { blast: 6, frag: 6, knife: 4, saw: 4, tools: 4 }

interface Means {
  glass?: boolean
  slowed?: boolean
  behind?: boolean
  bounces?: number
  felled?: number[]
}

export function hurt(
  w: World,
  v: Actor,
  by: Actor | undefined,
  dmg: number,
  part: Part,
  at: Vec3,
  dir: Vec3,
  cause: Cause,
  b?: Means,
): void {
  if (!v.alive || v.shield > 0 || w.rules.mirror || (w.over && w.rules.free)) return
  if (v.human && (w.rules.god || w.cinema)) dmg = w.rules.god ? Math.min(dmg, Math.max(0, v.health - 35)) : 0
  if (v.human && w.cinema) return
  v.health -= dmg
  v.hurtAgo = 0
  if (v.human && dmg > 0) {
    const l = Math.hypot(dir[0], dir[2]) || 1
    const shove = SHOVE[cause] ?? clamp(dmg / 40, 0.4, FLINCH)
    v.vel[0] += (dir[0] / l) * shove
    v.vel[2] += (dir[2] / l) * shove
  }
  const killed = v.health <= 0
  if (by?.human) {
    const { stats } = personOf(w, by)
    stats.hits++
    if (part === 'head') stats.heads++
  }
  const blade = cause === 'knife' && { blade: true }
  w.events.push({ type: 'hit', id: v.id, by: by?.id ?? -1, part, at, dir, damage: dmg, killed, ...blade })
  if (!killed) {
    if (by && !v.human) {
      alert(v, by)
      if (v.brain.target < 0) {
        v.brain.target = by.id
        v.brain.seen = 0.5
        v.brain.react = 0.35
        v.brain.last = copy(by.pos)
      }
    }
    return
  }
  v.alive = false
  v.health = 0
  v.deadFor = 0
  v.deaths++
  v.streak = 0
  v.reload = v.cycle = v.strike = -1
  v.queued = null
  const force = cause === 'blast' || cause === 'frag' ? 5 : WEAPONS[cause].force
  const c = w.cinema?.target === v.id ? w.cinema : null
  const next = c?.ahead?.[0]
  const beyond = next && actorById(w, next.id)
  if (c && next && beyond && screened(w, w.player.side, at, partAt(beyond, next.part))) c.ahead = []
  w.events.push({
    type: 'death',
    id: v.id,
    part,
    dir,
    force,
    cause,
    filmed: c !== null,
    through: !!c?.through,
    next: c?.ahead?.[0],
  })
  if (v.human) {
    const me = personOf(w, v)
    me.chain = 0
    if (me.slowing) {
      me.slowing = false
      w.events.push({ type: 'slow', id: v.id, on: false })
    }
  }
  const killer = by ?? v
  const kill: Kill = {
    by: killer.id,
    victim: v.id,
    byName: killer.name,
    victimName: v.name,
    byTeam: killer.team,
    victimTeam: v.team,
    cause,
    head: part === 'head',
    distance: Math.round(dist(killer.pos, v.pos)),
    glass: b?.glass ?? false,
    slowed: b?.slowed ?? false,
    ...(b?.behind && { behind: true }),
  }
  if (killer !== v) {
    killer.kills++
    killer.streak++
    w.score[killer.team] += v.kind === 'warden' ? 5 : 1
  }
  w.feed.push(kill)
  if (w.feed.length > 8) w.feed.shift()
  w.events.push({ type: 'kill', kill })
  if (v.kind === 'warden') {
    w.boss = 'down'
    award(w, killer.human ? killer : w.player, 1500, 'boss')
  }
  if (killer.human && v !== killer)
    reward(w, killer, kill, v, {
      bank: (b?.bounces ?? 0) > 0,
      felled: 1 + (b?.felled?.length ?? 0),
    })
}

export const CHAIN = 12

interface Manner {
  bank: boolean
  felled: number
}

function reward(w: World, p: Actor, k: Kill, v: Actor, how: Manner): void {
  const me = personOf(w, p)
  me.charge = !w.rules.free && p.streak % STREAK === 0 ? 1 : Math.min(1, me.charge + (k.head ? 0.4 : 0.28))
  for (const g of p.guns) {
    const { reserve, mag } = specOf(p, g.id)
    g.reserve = Math.min(reserve, g.reserve + Math.ceil(mag * 0.4))
  }
  me.stats.longest = Math.max(me.stats.longest, k.distance)
  me.stats.best = Math.max(me.stats.best, p.streak)
  me.multi = w.real - me.multiAt < 5 ? me.multi + 1 : 1
  me.multiAt = w.real
  if (v.kind !== 'warden') award(w, p, 100, 'kill')
  if (k.head) award(w, p, 50, 'head')
  if (k.distance >= FAR) award(w, p, 25 + Math.round(k.distance / 2), 'long', ` ${k.distance} m`)
  if (k.glass) award(w, p, 50, 'glass')
  if (k.slowed) award(w, p, 50, 'slowed')
  if (k.cause === 'blast' || k.cause === 'frag') award(w, p, 75, 'blast')
  if (k.cause === 'knife') award(w, p, k.behind ? 125 : 75, k.behind ? 'behind' : 'knife')
  me.chain = w.real - me.chainAt < CHAIN ? me.chain + 1 : 1
  me.chainAt = w.real
  if (me.chain >= 2) award(w, p, Math.min(300, 50 * me.chain), chainAward(me.chain))
  w.events.push({
    type: 'chain',
    count: me.chain,
    streak: p.streak,
    kill: k,
    boss: v.kind === 'warden',
    ...how,
    first: w.feed.length === 1 && w.score[0] + w.score[1] <= (v.kind === 'warden' ? 5 : 1),
  })
}

export function breakPane(w: World, i: number, at: Vec3, dir: Vec3): void {
  if (w.panes[i] !== 0) return
  w.panes[i] = 75
  w.events.push({ type: 'shatter', pane: i, at, dir })
}

const BLAST = 7.5

export function explode(w: World, i: number): void {
  const h = w.level.hazards[i]
  const s = w.hazards[i]
  s.health = 0
  s.fuse = -1
  s.back = 60
  const at = up(h.at, h.h * 0.6)
  w.events.push({ type: 'explode', at, radius: BLAST, hazard: i })
  const by = actorById(w, s.by)
  blastWolves(w, at, s.by, (d) => (d > BLAST ? 0 : 220 * (1 - d / BLAST) + 20))
  for (const a of w.actors) {
    if (!a.alive) continue
    const c = partAt(a, 'chest')
    const d = dist(at, c)
    if (d > BLAST || !clear(w.field, at, c)) continue
    if (by && a.side === by.side && a !== by) continue
    let dmg = 220 * (1 - d / BLAST) + 20
    if (a.human) dmg *= 0.4
    if (a.kind === 'warden') dmg *= 1.5
    hurt(w, a, by, dmg, 'chest', c, norm(sub(c, at)), 'blast')
  }
  w.level.panes.forEach((p, k) => {
    if (dist(p.c, at) < BLAST * 1.4) breakPane(w, k, p.c, norm(sub(p.c, at)))
  })
  w.level.hazards.forEach((o, k) => {
    const t = w.hazards[k]
    if (k !== i && t.health > 0 && t.fuse < 0 && dist(o.at, h.at) < BLAST) {
      t.fuse = between(w, 0.15, 0.4)
      t.by = s.by
    }
  })
}

const watched = (w: World, at: Vec3, within: number): boolean =>
  w.rules.free
    ? w.actors.some((a) => a.human && a.alive && dist(a.pos, at) <= within)
    : dist(w.player.pos, at) <= within

export function stepHazards(w: World, dt: number): void {
  w.hazards.forEach((s, i) => {
    if (s.fuse >= 0) {
      s.fuse -= dt
      if (s.fuse < 0) explode(w, i)
    } else if (s.health <= 0) {
      s.back -= dt
      if (s.back <= 0 && !watched(w, w.level.hazards[i].at, 25)) {
        s.health = 40
        w.events.push({ type: 'restore', what: 'hazard', index: i })
      }
    }
  })
  for (let i = 0; i < w.panes.length; i++) {
    if (w.panes[i] <= 0) continue
    w.panes[i] -= dt
    if (w.panes[i] <= 0) {
      if (!watched(w, w.level.panes[i].c, 30)) {
        w.panes[i] = 0
        w.events.push({ type: 'restore', what: 'pane', index: i })
      } else w.panes[i] = 5
    }
  }
}

export function bulletRate(w: World, b: Bullet): number {
  if (w.rules.free) return roundRate(w, b.pos, actorById(w, b.owner))
  if (w.cinema || w.slow <= 0) return 1
  const own = b.owner === w.player.id
  return 1 + ((own ? 2.2 : 0.3) - 1) * w.slow
}

function guide(w: World, b: Bullet): void {
  const c = w.cinema
  if (!c || c.bullet !== b.id) return
  const v = actorById(w, c.target)
  if (!v || !v.alive) return
  const to = partAt(v, c.part)
  c.at = to
  b.vel = scale(norm(sub(to, b.pos)), len(b.vel))
}

function clash(w: World, b: Bullet, by: Actor, d: Vec3, l: number): boolean {
  for (const o of w.bullets) {
    if (o.dead || o.side === b.side) continue
    const rel = sub(o.pos, b.pos)
    const t = clamp(dot(rel, d), 0, l)
    if (dist(add(b.pos, d, t), o.pos) < 0.3) {
      const me = personOf(w, by)
      o.dead = b.dead = true
      me.stats.clashes++
      w.events.push({ type: 'clash', at: copy(o.pos) })
      award(w, by, 250, 'clash')
      me.charge = Math.min(1, me.charge + 0.3)
      return true
    }
  }
  return false
}

function onward(w: World, b: Bullet, c: Cinema, v: Actor, part: Part): boolean {
  const next = c.ahead?.shift()
  const n = next && actorById(w, next.id)
  if (!next || !n || !n.alive || !c.passed) return false
  c.passed.push({ id: v.id, part, at: copy(b.pos) })
  b.felled = c.passed.map((s) => s.id)
  b.passed = v.id
  b.pierce--
  c.target = n.id
  c.part = next.part
  c.from = copy(b.pos)
  c.at = partAt(n, next.part)
  c.dir = norm(sub(c.at, c.from))
  c.length = dist(c.from, c.at)
  c.range = (c.range ?? 0) + c.length
  c.t = 0
  c.total = legTime(c.length)
  b.vel = scale(c.dir, len(b.vel))
  return true
}

function strike(w: World, b: Bullet, v: Actor, part: Part, d: Vec3): void {
  if (w.rules.mirror) return
  w.events.push({
    type: 'impact',
    at: copy(b.pos),
    normal: scale(d, -1),
    dir: d,
    surface: v.kind === 'warden' && part !== 'pack' ? 'armor' : 'flesh',
    power: WEAPONS[b.weapon].force,
  })
}

function fell(w: World, b: Bullet, v: Actor): void {
  b.felled = [...(b.felled ?? []), v.id]
  const n = b.felled.length
  const by = actorById(w, b.owner) ?? w.player
  if (n === 2) award(w, by, 150, 'split')
  if (n === 3) award(w, by, 250, 'hands')
}

function cross(w: World, b: Bullet, c: Cinema): void {
  b.prev = copy(b.pos)
  const v = actorById(w, c.target)
  if (!v || !v.alive) {
    b.dead = true
    land(w, b)
    return
  }
  c.at = partAt(v, c.part)
  const d = norm(sub(c.at, c.from))
  const to = lerp3(c.from, c.at, legShare(c.t, c.total, c.length))
  const l = dist(b.pos, to)
  const body = w.actors.some(
    (a) => a.alive && a.id !== v.id && a.side !== b.side && rayBody(a, b.pos, d, l, 1.15) !== null,
  )
  if (body || screened(w, b.side, b.pos, to) || !clear(w.field, b.pos, to)) {
    b.dead = true
    land(w, b)
    return
  }
  for (let i = 0; i < w.panes.length; i++) {
    if (w.panes[i] !== 0) continue
    const k = rayPane(w.level.panes[i], b.pos, d, l)
    if (k >= 0) {
      breakPane(w, i, add(b.pos, d, k), d)
      b.glass = true
    }
  }
  b.pos = to
  b.travelled += l
  b.vel = scale(d, len(b.vel))
  if (c.t < c.total) return
  const part = c.part
  hurt(w, v, actorById(w, b.owner), damageOf(w, b, w.player, v, part), part, copy(b.pos), d, b.weapon, b)
  c.through = !v.alive
  if (!v.alive) fell(w, b, v)
  strike(w, b, v, part, d)
  if (!v.alive && onward(w, b, c, v, part)) return
  land(w, b, true)
  b.dead = true
}

function seek(w: World, b: Bullet): void {
  const v = b.seek && actorById(w, b.seek.id)
  if (!b.seek || !v || !v.alive) {
    b.seek = null
    b.dead = true
    return
  }
  b.vel = scale(norm(sub(partAt(v, b.seek.part), b.pos)), len(b.vel))
}

function fly(w: World, b: Bullet, dt: number): void {
  if (b.hero && w.cinema?.bullet === b.id && crossing(w.cinema)) {
    cross(w, b, w.cinema)
    return
  }
  b.prev = copy(b.pos)
  b.age += dt
  if (b.hero) guide(w, b)
  else if (b.seek) {
    seek(w, b)
    if (b.dead) return
  } else b.vel[1] -= GRAVITY * dt
  const speed = len(b.vel)
  const d = scale(b.vel, 1 / speed)
  let l = speed * dt
  const by = actorById(w, b.owner)
  const own = by?.human ?? false
  const spec = specOf(by, b.weapon)
  const wall = cast(w.field, b.pos, d, l)
  if (wall) l = wall.t
  let hazard = -1
  w.level.hazards.forEach((h, i) => {
    if (w.hazards[i].health <= 0) return
    const t = rayCylinder(h.at, h.r, h.h, b.pos, d, l)
    if (t >= 0) {
      l = t
      hazard = i
    }
  })
  let victim: Actor | null = null
  let part: Part = 'chest'
  const late = lateOf(w, b)
  for (const a of w.actors) {
    if (!a.alive || a.side === b.side || a.id === b.passed) continue
    if (b.hero && (w.cinema?.ahead || b.felled?.length) && a.id !== w.cinema?.target) continue
    const h = rayBody(asSeen(w, a, late), b.pos, d, l, own ? 1.15 : 1)
    if (h) {
      l = h.t
      victim = a
      part = h.part
    }
  }
  const animal = rayWolf(w, b.pos, d, l, late)
  if (animal) l = animal.t
  if (by && own && personOf(w, by).slow > 0.3 && !w.rules.noClash && clash(w, b, by, d, l)) return
  for (let i = 0; i < w.panes.length; i++) {
    if (w.panes[i] !== 0) continue
    const t = rayPane(w.level.panes[i], b.pos, d, l)
    if (t >= 0) {
      breakPane(w, i, add(b.pos, d, t), d)
      b.glass = true
    }
  }
  const p = w.player
  if (by !== p && !b.whizzed && b.side !== p.side && p.alive) {
    const e = eyeOf(p)
    const t = clamp(dot(sub(e, b.pos), d), 0, l)
    const near = add(b.pos, d, t)
    if (victim !== p && dist(near, e) < 2.2) {
      b.whizzed = true
      w.events.push({ type: 'whiz', at: near })
    }
  }
  b.pos = add(b.pos, d, l)
  b.travelled += l
  if (animal) {
    hitWolf(w, animal, b.pos, d, spec.damage * carried(spec, b.travelled), b.owner)
    b.dead = true
    if (b.hero) land(w, b)
    return
  }
  if (victim) {
    const v: Actor = victim
    const c = b.hero ? w.cinema : null
    if (c?.through && c.target === v.id) part = c.part
    if (b.seek?.id === v.id) part = b.seek.part
    b.seek = null
    hurt(w, v, by, damageOf(w, b, by, v, part), part, copy(b.pos), d, b.weapon, b)
    if (c) c.through = c.target === v.id && !v.alive && pierces(b, v, part)
    const carries = own && b.weapon === 'sniper' && !v.alive && v.kind !== 'warden'
    if (carries) fell(w, b, v)
    strike(w, b, v, part, d)
    if (c?.through && onward(w, b, c, v, part)) return
    if (b.hero) land(w, b, true)
    if (b.pierce > 0 && !v.alive && !b.hero) {
      b.pierce--
      b.passed = v.id
      b.vel = scale(b.vel, 0.7)
      if (carries) {
        const s = behind(w, b.side, b.pos, d, b.felled ?? [])
        const next = s && actorById(w, s.id)
        if (s && next && !screened(w, b.side, b.pos, partAt(next, s.part))) b.seek = s
      }
    } else b.dead = true
    return
  }
  if (hazard >= 0) {
    const s = w.hazards[hazard]
    w.events.push({
      type: 'impact',
      at: copy(b.pos),
      normal: scale(d, -1),
      dir: d,
      surface: 'metal',
      power: spec.force,
    })
    b.dead = true
    if (own && !w.rules.mirror) {
      s.health -= spec.damage
      s.by = b.owner
      if (s.health <= 0 && s.fuse < 0) {
        s.health = 1
        s.fuse = 0.05
      }
    }
    if (b.hero) land(w, b)
    return
  }
  if (wall) {
    w.events.push({
      type: 'impact',
      at: copy(b.pos),
      normal: wall.normal,
      dir: d,
      surface: wall.surface,
      power: spec.force,
    })
    b.dead = true
    if (b.hero) land(w, b)
    return
  }
  if (b.travelled > 400 || b.age > 4) {
    b.dead = true
    if (b.hero) land(w, b)
  }
}

function land(w: World, b: Bullet, struck = false): void {
  const c = w.cinema
  if (!c || c.bullet !== b.id) return
  if (!struck) c.through = false
  c.phase = 'after'
  c.t = 0
  c.at = copy(b.pos)
  c.dir = norm(b.vel)
}

export function stepBullets(w: World, dt: number): void {
  for (const b of w.bullets) if (!b.dead) fly(w, b, dt * bulletRate(w, b))
  if (w.bullets.some((b) => b.dead)) w.bullets = w.bullets.filter((b) => !b.dead)
}

export function lead(from: Vec3, target: Actor, part: Part, weapon: ArmId): Vec3 {
  const speed = WEAPONS[weapon].speed
  let to = partAt(target, part)
  const t = dist(from, to) / speed
  to = add(to, [target.vel[0], 0, target.vel[2]], t)
  if (!isGadget(weapon)) to[1] += 0.5 * GRAVITY * t * t
  return norm(sub(to, from))
}
