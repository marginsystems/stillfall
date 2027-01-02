import { eyeOf, GRAVITY, gunOf, muzzleOf, partAt, rayBody } from './body.ts'
import { cast, clear, rayCylinder, rayPane } from './collide.ts'
import { actorById, award, breakPane, hear, hurt, scatter } from './combat.ts'
import type { GadgetId, Part } from './kinds.ts'
import { roundRate } from './bubble.ts'
import type { Surface, Vec3 } from './level.ts'
import { asSeen, lateOf } from './past.ts'
import { personOf } from './person.ts'
import type { Actor, Person, Thrown, World } from './types.ts'
import { add, copy, dist, dot, len, mix, norm, scale, sub } from './vec.ts'
import { PART_SCALE, WEAPONS } from './weapons.ts'

const TOOLS = 5
const FALL: Record<GadgetId, number> = { saw: 0, tools: GRAVITY }
const LOFT = 0.5
const BOUNCES = 3
const LINGER = 6
const SCENT = 24
export const LIVE_SAW = 32
const BITE = 0.06

const dodges = (w: World, t: Thrown, a: Actor): boolean => t.kind === 'saw' && !!w.rules.free && a.human

export const nextTool = (me: Person): number => me.tosses % TOOLS

export function toss(w: World, a: Actor, kind: GadgetId, dir: Vec3, spread: number): Thrown {
  const spec = WEAPONS[kind]
  const me = personOf(w, a)
  const d = scatter(me, dir, spread)
  const eye = eyeOf(a)
  const vel = scale(d, kind === 'saw' && w.rules.free ? LIVE_SAW : spec.speed)
  if (kind === 'tools') {
    const wall = cast(w.field, eye, d, 40)
    let reach = Math.min(30, Math.max(8, wall?.t ?? 20))
    let top = 0.97
    for (const o of w.actors) {
      if (!o.alive || o.side === a.side) continue
      const c = partAt(o, 'chest')
      const gap = dist(c, eye)
      const k = dot(norm(sub(c, eye)), d)
      if (gap < 40 && k > top) {
        top = k
        reach = Math.max(3, gap)
      }
    }
    vel[1] += LOFT * GRAVITY * (reach / spec.speed)
  }
  const t: Thrown = {
    id: w.nextId++,
    kind,
    variant: kind === 'tools' ? nextTool(me) : 0,
    owner: a.id,
    team: a.team,
    side: a.side,
    pos: copy(eye),
    prev: copy(eye),
    vel,
    from: muzzleOf(a),
    age: 0,
    bounces: 0,
    pierce: spec.pierce,
    struck: [],
    live: true,
    rest: 0,
    slowed: a.human && me.slowing,
    glass: false,
    late: a.human ? me.late : undefined,
    born: w.tick,
  }
  if (kind === 'tools') me.tosses++
  gunOf(a).ammo--
  w.thrown.push(t)
  w.events.push({ type: 'throw', id: a.id, kind, variant: t.variant, at: t.from, dir: d, thrown: t.id, vel: copy(vel) })
  if (a.human) {
    me.stats.shots++
    hear(w, a)
  }
  return t
}

const clank = (w: World, t: Thrown, normal: Vec3, dir: Vec3, surface: Surface, power: number): void => {
  const { id: thrown, kind, variant, live } = t
  const [at, vel] = [copy(t.pos), copy(t.vel)]
  w.events.push({ type: 'clank', thrown, vel, live, kind, variant, at, normal, dir, surface, power })
}

function steer(w: World, t: Thrown, dt: number): void {
  const speed = len(t.vel)
  const d = scale(t.vel, 1 / speed)
  const late = lateOf(w, t)
  let best: Vec3 | null = null
  let top = t.bounces > 0 ? 0.8 : t.kind === 'tools' ? 0.97 : 0.985
  for (const a of w.actors) {
    if (!a.alive || a.side === t.side || t.struck.includes(a.id) || dodges(w, t, a)) continue
    const c = partAt(asSeen(w, a, late), 'chest')
    const gap = dist(c, t.pos)
    if (gap > (t.kind === 'saw' ? SCENT : 45) || gap < 0.5) continue
    const to = norm(sub(c, t.pos))
    const k = dot(to, d)
    if (k > top && clear(w.field, t.pos, c)) {
      top = k
      best = to
    }
  }
  if (!best) return
  if (t.kind === 'tools') {
    const pull = Math.min(1, dt * 4)
    const flat = Math.hypot(t.vel[0], t.vel[2])
    const x = mix(d[0], best[0], pull)
    const z = mix(d[2], best[2], pull)
    const k = flat / (Math.hypot(x, z) || 1)
    t.vel = [x * k, t.vel[1], z * k]
    return
  }
  const pull = Math.min(1, dt * (t.bounces > 0 ? 9 : 2.5))
  t.vel = scale(norm([mix(d[0], best[0], pull), mix(d[1], best[1], pull), mix(d[2], best[2], pull)]), speed)
}

function damage(t: Thrown, v: Actor, part: Part): number {
  const base = WEAPONS[t.kind].damage
  if (v.kind === 'warden') return base * (part === 'pack' ? 3 : part === 'head' ? 1.5 : 0.8)
  return base * Math.max(0.9, PART_SCALE[part])
}

function fly(w: World, t: Thrown, dt: number): void {
  t.prev = copy(t.pos)
  t.age += dt
  if (t.rest > 0) {
    t.rest += dt
    return
  }
  if (t.live) steer(w, t, dt)
  t.vel[1] -= (t.live ? FALL[t.kind] : GRAVITY * 1.4) * dt
  const speed = len(t.vel)
  if (speed < 1e-4) return
  const d = scale(t.vel, 1 / speed)
  let l = speed * dt
  const wall = cast(w.field, t.pos, d, l + 0.05)
  let stop = false
  if (wall && wall.t <= l + 0.04) {
    l = Math.max(0, wall.t - 0.04)
    stop = true
  }
  let hazard = -1
  if (t.live)
    w.level.hazards.forEach((h, i) => {
      if (w.hazards[i].health <= 0) return
      const k = rayCylinder(h.at, h.r + 0.1, h.h, t.pos, d, l)
      if (k >= 0) {
        l = k
        hazard = i
      }
    })
  let victim: Actor | null = null
  let part: Part = 'chest'
  const late = lateOf(w, t)
  if (t.live)
    for (const a of w.actors) {
      if (!a.alive || a.side === t.side || t.struck.includes(a.id)) continue
      const body = asSeen(w, a, late)
      const h = dodges(w, t, a)
        ? rayBody(body, t.pos, d, l, 1, BITE)
        : rayBody(body, t.pos, d, l, t.kind === 'saw' ? 1.7 : 1.6)
      if (h) {
        l = h.t
        victim = a
        part = h.part
      }
    }
  if (t.live)
    for (let i = 0; i < w.panes.length; i++) {
      if (w.panes[i] !== 0) continue
      const k = rayPane(w.level.panes[i], t.pos, d, l)
      if (k >= 0) {
        breakPane(w, i, add(t.pos, d, k), d)
        t.glass = true
      }
    }
  t.pos = add(t.pos, d, l)
  const by = actorById(w, t.owner)
  if (victim) {
    const v: Actor = victim
    t.struck.push(v.id)
    hurt(w, v, by, damage(t, v, part), part, copy(t.pos), d, t.kind, t)
    if (!v.alive && by?.human) {
      if (t.kind === 'tools') award(w, by, 50, 'tools')
      else if (t.bounces > 0) award(w, by, 75, 'bank')
      else if (t.struck.length > 1) award(w, by, 75, 'saw')
    }
    const felled = w.rules.mirror ? v.shield <= 0 : !v.alive
    if (t.kind === 'saw' && t.pierce > 0 && felled) t.pierce--
    else {
      t.live = false
      t.vel = [-t.vel[0] * 0.12, 3.5, -t.vel[2] * 0.12]
    }
    clank(w, t, scale(d, -1), d, v.kind === 'warden' ? 'armor' : 'flesh', 1)
    return
  }
  if (hazard >= 0) {
    const s = w.hazards[hazard]
    if (!w.rules.mirror) {
      s.health -= WEAPONS[t.kind].damage
      s.by = t.owner
      if (s.health <= 0 && s.fuse < 0) {
        s.health = 1
        s.fuse = 0.05
      }
    }
    t.live = false
    t.vel = [-t.vel[0] * 0.15, 3, -t.vel[2] * 0.15]
    clank(w, t, scale(d, -1), d, 'metal', 1)
    return
  }
  if (!stop || !wall) return
  const n = wall.normal
  const into = dot(t.vel, n)
  const back = add(t.vel, n, -2 * into)
  if (t.kind === 'saw' && t.live) {
    t.bounces++
    t.live = t.bounces <= BOUNCES
    t.vel = scale(back, t.live ? 0.9 : 0.12)
    if (t.live) t.struck = []
    clank(w, t, n, d, wall.surface, 1)
    return
  }
  t.live = false
  t.bounces++
  const keep = add(t.vel, n, -into)
  t.vel = add(scale(keep, 0.45), n, -into * 0.3)
  if (n[1] > 0.5 && (len(t.vel) < 1.5 || t.bounces > 6)) {
    t.vel = [0, 0, 0]
    t.rest = 1e-3
  }
  if (speed > 2.5) clank(w, t, n, d, wall.surface, Math.min(1, speed / 25))
}

export function stepThrown(w: World, dt: number): void {
  if (!w.thrown.length || dt <= 0) return
  const rate = (t: Thrown): number => {
    if (w.rules.free) return roundRate(w, t.pos, actorById(w, t.owner))
    return !t.live || w.cinema || w.slow <= 0 ? 1 : 1 + 1.6 * w.slow
  }
  for (const t of w.thrown) fly(w, t, dt * rate(t))
  w.thrown = w.thrown.filter((t) => t.rest < LINGER && t.age < 14)
  if (w.thrown.length > 24) w.thrown.splice(0, w.thrown.length - 24)
}
