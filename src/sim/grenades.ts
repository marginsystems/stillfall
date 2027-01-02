import { eyeOf, GRAVITY, partAt, rayBody } from './body.ts'
import { roundRate } from './bubble.ts'
import { cast, clear, rayPane } from './collide.ts'
import type { Hit } from './collide.ts'
import { aimDir } from './accuracy.ts'
import { actorById, award, breakPane, bulletRate, hurt } from './combat.ts'
import type { LobId } from './kinds.ts'
import type { Vec3 } from './level.ts'
import { personOf } from './person.ts'
import { between } from './random.ts'
import { addCloud, CLOUD_LIFE, cloudAt, veiled } from './smoke.ts'
import type { Actor, Controls, Lob, Pouch, World } from './types.ts'
import { add, clamp, copy, dist, dot, ease, heading, len, mix, norm, scale, sub, up } from './vec.ts'

export const FRAGS = 1
export const SECONDS = 2
export const PULL = 0.34
export const RELEASE = 0.13
export const RECOVER = 0.46
export const FUSE: Record<LobId, number> = { frag: 3, flash: 1.5, smoke: 1.8 }
const THROW = 17
const LIFT = 0.15
const CARRIED = 0.6
export const DEADLY = 3.5
export const HURTS = 7
const MOST_HURT = 160
const EDGE_HURT = 75
const LEAST_HURT = 12
const PEEKING = 0.6
const SYMPATHY = 3.5
const BLIND_LEAST = 1
export const BLIND_MOST = 3
const BLIND_NEAR = 6
const BLIND_FAR = 34
const BLIND_ASIDE = 0.1
const BLIND_MISSES = 0.14
const NO_BARREL = 255
const SIZE = 0.06
const GRAZING = 0.01
const SPRINGS = 0.4
const KEEPS = 0.7
const SETTLES = 0.9
const ROLLS = 3.2
const RESTS = 0.15
const QUIET = 1.2
const SHOT_AT = 0.16
const HUNG_AT = 0.34
const HELD = 0.3
const OWN_PACE = 2.2
const WAITS = 1.5
const MOST_LOBS = 32

export const fill = (): Pouch => ({
  frag: FRAGS,
  second: SECONDS,
  held: null,
  next: null,
  down: null,
  pull: 0,
  swing: -1,
})

const shelf = (kind: LobId): 'frag' | 'second' => (kind === 'frag' ? 'frag' : 'second')
const leftOf = (p: Pouch, kind: LobId): number => p[shelf(kind)]
export const handling = (a: Actor): boolean => !!a.pouch?.held

export function stow(a: Actor): void {
  const p = a.pouch
  if (!p || p.swing >= RELEASE) return
  Object.assign(p, { held: null, next: null, pull: 0, swing: -1 })
}

interface Motion {
  pos: Vec3
  vel: Vec3
  still: boolean
}

type Touch = (hit: Hit, speed: number) => void

function glide(w: World, m: Motion, dt: number, touch?: Touch): void {
  if (m.still) return
  m.vel[1] -= GRAVITY * dt
  let left = dt
  for (let i = 0; i < 3 && left > 1e-5; i++) {
    const speed = len(m.vel)
    if (speed < 1e-4) return
    const d = scale(m.vel, 1 / speed)
    const l = speed * left
    const hit = cast(w.field, m.pos, d, l + SIZE / GRAZING)
    const steep = hit ? Math.max(1e-6, -dot(d, hit.normal)) : 1
    const gone = hit ? Math.max(0, hit.t - SIZE / steep) : l
    if (!hit || gone >= l) {
      m.pos = add(m.pos, d, l)
      return
    }
    m.pos = add(add(m.pos, d, gone), hit.normal, Math.max(0, SIZE - (hit.t - gone) * steep))
    left -= gone / speed
    const into = -dot(m.vel, hit.normal)
    const along = add(m.vel, hit.normal, into)
    if (hit.normal[1] > 0.6 && into < SETTLES) {
      const pace = len(along)
      m.vel = scale(along, pace > 1e-4 ? Math.max(0, 1 - (ROLLS * dt) / pace) : 0)
      m.still = len(m.vel) < RESTS
      return
    }
    m.vel = add(scale(along, KEEPS), hit.normal, into * SPRINGS)
    touch?.(hit, into)
  }
}

function launchOf(a: Actor): Motion {
  const d = aimDir(a)
  const pitch = Math.min(1.4, Math.asin(clamp(d[1], -1, 1)) + LIFT * (1 - Math.abs(d[1])))
  return { pos: eyeOf(a), vel: add(scale(heading(a.yaw, pitch), THROW), a.vel, CARRIED), still: false }
}

export function arcOf(w: World, a: Actor, kind: LobId, dt: number): Vec3[] {
  const m = launchOf(a)
  const out = [copy(m.pos)]
  for (let t = 0; t < FUSE[kind] && !m.still; t += dt) {
    glide(w, m, dt)
    out.push(copy(m.pos))
  }
  return out
}

function release(w: World, a: Actor, kind: LobId): void {
  const me = personOf(w, a)
  const { pos, vel } = launchOf(a)
  const free = a.human && (me.slowing || w.halt?.by === a.side)
  const lob: Lob = {
    id: w.nextId++,
    kind,
    owner: a.id,
    side: a.side,
    pos,
    prev: copy(pos),
    vel,
    from: copy(pos),
    age: 0,
    still: false,
    free,
    hung: 0,
  }
  w.lobs.push(lob)
  w.events.push({ type: 'lob', what: 'throw', id: a.id, kind, lob: lob.id, at: copy(pos), vel: copy(vel), free })
}

export function stepHand(w: World, a: Actor, c: Pick<Controls, 'lob'>, dt: number): void {
  const p = a.pouch
  if (!p) return
  const want = c.lob ?? null
  if (want && want !== p.down && !p.held) p.next = want
  p.down = want
  if (p.held && p.swing >= 0) {
    const before = p.swing
    p.swing += dt
    if (before < RELEASE && p.swing >= RELEASE) {
      p[shelf(p.held)]--
      release(w, a, p.held)
    }
    if (p.swing >= RECOVER) Object.assign(p, { held: null, pull: 0, swing: -1 })
    return
  }
  if (!p.held) {
    if (!p.next) return
    if (leftOf(p, p.next) <= 0) p.next = null
    else if (a.strike < 0 && a.cycle < 0) {
      const kind = p.next
      a.reload = -1
      Object.assign(p, { held: kind, next: null, pull: 0 })
      w.events.push({ type: 'lob', what: 'ready', id: a.id, kind })
    }
    return
  }
  p.pull = Math.min(1, p.pull + dt / PULL)
  if (p.pull >= 1 && want !== p.held) p.swing = 0
}

export function dazzle(w: World, a: Actor, at: Vec3): number {
  const eye = eyeOf(a)
  const d = dist(eye, at)
  if (d > BLIND_FAR || !clear(w.field, at, eye) || veiled(w, at, eye)) return 0
  const seen = dot(heading(a.yaw, a.pitch), norm(sub(at, eye)))
  const near = 1 - clamp((d - BLIND_NEAR) / (BLIND_FAR - BLIND_NEAR), 0, 1)
  const share = near * ease(clamp((seen + BLIND_ASIDE) / (0.75 + BLIND_ASIDE), 0, 1))
  return share < BLIND_MISSES ? 0 : mix(BLIND_LEAST, BLIND_MOST, share)
}

export const blastAt = (d: number): number =>
  d <= DEADLY ? MOST_HURT : d >= HURTS ? 0 : mix(EDGE_HURT, LEAST_HURT, (d - DEADLY) / (HURTS - DEADLY))

export function reaches(w: World, a: Actor, at: Vec3): number {
  const open = (to: Vec3): boolean => clear(w.field, at, to)
  const chest = partAt(a, 'chest')
  const d = dist(chest, at)
  if (d >= HURTS) return 0
  if (open(chest)) return blastAt(d)
  return open(eyeOf(a)) || open(up(a.pos, 0.3)) ? blastAt(d) * PEEKING : 0
}

function shatter(w: World, t: Lob, at: Vec3, by: Actor | undefined): number {
  let felled = 0
  for (const a of w.actors) {
    if (!a.alive || (a.side === t.side && a.id !== t.owner)) continue
    const dmg = reaches(w, a, at)
    if (dmg <= 0) continue
    const c = partAt(a, 'chest')
    const way = norm(sub(c, at))
    hurt(w, a, a === by ? undefined : by, dmg, 'chest', c, way, 'frag', { slowed: t.hung > 0.5 })
    if (!a.alive && a !== by) felled++
  }
  w.level.panes.forEach((p, k) => {
    if (dist(p.c, at) < HURTS * 1.3) breakPane(w, k, p.c, norm(sub(p.c, at)))
  })
  w.level.hazards.forEach((h, k) => {
    const s = w.hazards[k]
    if (s.health <= 0 || s.fuse >= 0 || dist(h.at, at) > HURTS * 0.7) return
    s.fuse = between(w, 0.15, 0.4)
    s.by = t.owner
  })
  for (const o of w.lobs) if (o !== t && o.kind === 'frag' && dist(o.pos, at) < SYMPATHY) o.age = FUSE.frag
  return felled
}

function flare(w: World, t: Pick<Lob, 'side' | 'owner'>, at: Vec3): void {
  for (const a of w.actors)
    if (a.alive && (a.side !== t.side || a.id === t.owner)) a.blind = Math.max(a.blind ?? 0, dazzle(w, a, at))
}

function burst(w: World, t: Lob, shot: boolean): void {
  const at = up(t.pos, 0.08)
  const by = actorById(w, t.owner)
  w.events.push({ type: 'lob', what: 'burst', kind: t.kind, lob: t.id, at, shot })
  if (t.kind === 'flash') flare(w, t, at)
  if (t.kind === 'smoke') addCloud(w, cloudAt(w.field, t.id & 0xffff, at))
  if (t.kind !== 'frag') return
  w.events.push({ type: 'explode', at, radius: HURTS, hazard: NO_BARREL })
  const felled = shatter(w, t, at, by)
  if (shot && felled && by?.human) award(w, by, 100, 'setoff')
}

function shotBy(w: World, t: Lob, dt: number): boolean {
  const size = mix(SHOT_AT, HUNG_AT, t.hung)
  for (const b of w.bullets) {
    if (b.dead) continue
    const speed = len(b.vel)
    const d = scale(b.vel, 1 / speed)
    const k = dot(sub(t.pos, b.pos), d)
    if (k < 0 || k > speed * dt * bulletRate(w, b) + size || dist(add(b.pos, d, k), t.pos) > size) continue
    if (!clear(w.field, b.pos, t.pos)) continue
    if (w.actors.some((a) => a.alive && a.side !== b.side && rayBody(a, b.pos, d, k))) continue
    b.dead = true
    t.owner = b.owner
    t.side = b.side
    return true
  }
  return false
}

function paceOf(w: World, t: Lob): number {
  const by = t.free ? actorById(w, t.owner) : undefined
  if (w.rules.free) return roundRate(w, t.pos, by)
  return w.cinema ? 1 : mix(1, t.free ? OWN_PACE : HELD, w.slow)
}

function fly(w: World, t: Lob, dt: number): void {
  const before = copy(t.pos)
  t.prev = before
  t.age += dt
  glide(w, t, dt, ({ normal, surface }, speed) => {
    if (speed < QUIET) return
    const [at, vel] = [copy(t.pos), copy(t.vel)]
    const power = Math.min(1, speed / 12)
    w.events.push({ type: 'lob', what: 'bounce', kind: t.kind, lob: t.id, at, vel, normal, surface, power })
  })
  const way = sub(t.pos, before)
  const l = len(way)
  if (l < 1e-5) return
  const d = scale(way, 1 / l)
  for (let i = 0; i < w.panes.length; i++) {
    const k = w.panes[i] === 0 ? rayPane(w.level.panes[i], before, d, l) : -1
    if (k < 0) continue
    breakPane(w, i, add(before, d, k), d)
    t.vel = scale(t.vel, KEEPS)
  }
}

export function driftLob(w: World, t: Lob, dt: number): void {
  const pace = paceOf(w, t)
  t.hung = clamp(1 - pace, 0, 1)
  fly(w, t, dt * pace)
}

export function foresee(w: World, t: Lob, dt: number): void {
  const pace = paceOf(w, t)
  t.age += dt * pace
  glide(w, t, dt * pace)
}

export function stepLobs(w: World, dt: number): void {
  for (const a of w.actors) if (a.blind) a.blind = a.alive ? Math.max(0, a.blind - dt) : 0
  if (dt <= 0) return
  for (const c of w.clouds) c.age += dt * (w.rules.free ? roundRate(w, c.at, undefined) : 1)
  if (w.clouds.length) w.clouds = w.clouds.filter((c) => c.age < CLOUD_LIFE)
  if (!w.lobs.length) return
  const over = new Set<Lob>()
  for (const t of w.lobs) {
    driftLob(w, t, dt)
    if (w.rules.mirror) {
      if (t.age > FUSE[t.kind] + WAITS) over.add(t)
      continue
    }
    const shot = t.kind === 'frag' && shotBy(w, t, dt)
    if (!shot && t.age < FUSE[t.kind]) continue
    over.add(t)
    burst(w, t, shot)
  }
  if (over.size) {
    w.lobs = w.lobs.filter((t) => !over.has(t))
    w.bullets = w.bullets.filter((b) => !b.dead)
  }
  if (w.lobs.length > MOST_LOBS) w.lobs.splice(0, w.lobs.length - MOST_LOBS)
}
