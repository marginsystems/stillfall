import { eyeOf, gunOf, partAt, rayBody } from './body.ts'
import { cast, clear, floorAt, rayCylinder, rayPane, STEP_UP } from './collide.ts'
import { breakPane, hurt } from './combat.ts'
import { isBlade } from './kinds.ts'
import type { Blow, Part } from './kinds.ts'
import type { Vec3 } from './level.ts'
import { asSeen } from './past.ts'
import { hitWolf, rayWolf } from './wolves.ts'
import { personOf } from './person.ts'
import type { Actor, Controls, Stance, World } from './types.ts'
import { add, clamp, dot, flat, heading, norm, pitchOf, rightOf, scale, sub, wrap, yawOf } from './vec.ts'

interface Spec {
  time: number
  lands: number
  reach: number
  wide: number
  tall: number
  damage: number
  side: number
}

export const BLOWS: Record<Blow, Spec> = {
  quick: { time: 0.7, lands: 0.17, reach: 1.85, wide: 0.28, tall: 0.34, damage: 70, side: -0.7 },
  slash: { time: 0.5, lands: 0.15, reach: 1.85, wide: 0.28, tall: 0.34, damage: 70, side: -0.7 },
  return: { time: 0.5, lands: 0.15, reach: 1.85, wide: 0.28, tall: 0.34, damage: 70, side: 0.7 },
  stab: { time: 0.86, lands: 0.28, reach: 2.35, wide: 0.13, tall: 0.24, damage: 100, side: 0 },
  hack: { time: 1.15, lands: 0.46, reach: 1.9, wide: 0.3, tall: 0.4, damage: 70, side: -0.5 },
}

export const LUNGE = 2.6
const STOP = 1.15
const DASH = 9
export const DASH_GRIP = 26
const AHEAD = 0.4
const TILT = 0.7
const KEEP = 0.24
const READY = 0.5
const BEHIND = 0.5
const BARREL = 20
const ON_PERSON = 45
const ON_BACK = 60

export const striking = (a: Actor): boolean => a.strike >= 0
const lateFor = (w: World, a: Actor): number => (a.human ? (personOf(w, a).late ?? 0) : 0)

export const fromBehind = (by: Vec3, v: Stance): boolean => {
  const way = norm([v.pos[0] - by[0], 0, v.pos[2] - by[2]])
  return dot(way, heading(v.yaw)) > BEHIND
}

export function swing(w: World, a: Actor, blow: Blow): void {
  if (a.cycle >= 0) a.cycle = 0
  a.reload = -1
  a.strike = 0
  a.blow = blow
  a.queued = null
  w.events.push({ type: 'strike', id: a.id, blow })
}

export function drop(a: Actor): void {
  a.strike = -1
  a.queued = null
}

interface Mark {
  victim: Actor
  stance: Stance
  part: Part
  t: number
  way: Vec3
}

const RINGS: readonly number[] = [0.35, 0.7, 1]
const AROUND = 8

function touch(s: Stance, o: Vec3, a: Actor, spec: Spec): (Omit<Mark, 'victim' | 'stance'> & { off: number }) | null {
  const ahead = heading(a.yaw, a.pitch)
  const hit = rayBody(s, o, ahead, spec.reach)
  if (hit) return { ...hit, way: ahead, off: 0 }
  for (const off of RINGS)
    for (let i = 0; i < AROUND; i++) {
      const turn = (i / AROUND) * Math.PI * 2
      const way = heading(a.yaw + Math.cos(turn) * off * spec.wide, a.pitch + Math.sin(turn) * off * spec.tall)
      const near = rayBody(s, o, way, spec.reach)
      if (near) return { t: near.t, part: near.part === 'head' ? 'chest' : near.part, way, off }
    }
  return null
}

function find(w: World, a: Actor, o: Vec3, spec: Spec): Mark | null {
  const late = lateFor(w, a)
  let best: Mark | null = null
  let rank = Infinity
  for (const victim of w.actors) {
    if (!victim.alive || victim.side === a.side) continue
    const stance = asSeen(w, victim, late)
    if (flat(stance.pos, a.pos) > spec.reach + 1) continue
    const m = touch(stance, o, a, spec)
    if (!m || m.off * 4 + m.t >= rank) continue
    if (cast(w.field, o, m.way, m.t, true)) continue
    rank = m.off * 4 + m.t
    best = { victim, stance, part: m.part, t: m.t, way: m.way }
  }
  return best
}

function paneBefore(w: World, o: Vec3, d: Vec3, max: number): { pane: number; t: number } | null {
  let pane = -1
  let t = max
  for (let i = 0; i < w.panes.length; i++) {
    if (w.panes[i] !== 0) continue
    const k = rayPane(w.level.panes[i], o, d, t)
    if (k < 0) continue
    t = k
    pane = i
  }
  return pane < 0 ? null : { pane, t }
}

function woundOf(a: Actor, v: Actor, part: Part, behind: boolean, damage: number): number {
  const weak = behind || part === 'head' || part === 'pack'
  if (v.kind === 'warden') return damage * (behind || part === 'pack' ? 3 : 0.8) * (a.human ? 1 : 0.25)
  if (!a.human && v.human) return behind ? ON_BACK : ON_PERSON
  return weak ? Math.max(damage, v.maxHealth) : damage
}

function wound(w: World, a: Actor, m: Mark, o: Vec3, dir: Vec3, damage: number): void {
  if (w.rules.mirror) return
  const { victim, part, way } = m
  const behind = fromBehind(a.pos, m.stance)
  const at = add(o, way, m.t)
  if (a.human) personOf(w, a).stats.shots++
  hurt(w, victim, a, woundOf(a, victim, part, behind, damage), part, at, dir, 'knife', {
    slowed: a.human && personOf(w, a).slowing,
    behind: behind && victim.kind !== 'warden',
  })
  const surface = victim.kind === 'warden' && part !== 'pack' ? 'armor' : 'flesh'
  w.events.push({ type: 'cut', id: a.id, at, normal: scale(way, -1), dir, surface, power: damage / 70 })
}

function scrape(w: World, a: Actor, o: Vec3, d: Vec3, dir: Vec3, reach: number): void {
  const wall = cast(w.field, o, d, reach)
  let t = wall?.t ?? reach
  let barrel = -1
  w.level.hazards.forEach((h, i) => {
    if (w.hazards[i].health <= 0) return
    const k = rayCylinder(h.at, h.r, h.h, o, d, t)
    if (k < 0) return
    t = k
    barrel = i
  })
  const at = add(o, d, t)
  if (barrel >= 0) {
    w.events.push({ type: 'cut', id: a.id, at, normal: scale(d, -1), dir, surface: 'metal', power: 1 })
    if (!a.human || w.rules.mirror) return
    const s = w.hazards[barrel]
    s.health -= BARREL
    s.by = a.id
    if (s.health <= 0 && s.fuse < 0) {
      s.health = 1
      s.fuse = 0.05
    }
  } else if (wall)
    w.events.push({ type: 'cut', id: a.id, at, normal: wall.normal, dir, surface: wall.surface, power: 1 })
}

function land(w: World, a: Actor, spec: Spec): void {
  const o = eyeOf(a)
  const ahead = heading(a.yaw, a.pitch)
  const m = find(w, a, o, spec)
  const way = m?.way ?? ahead
  const dir = norm(add(way, rightOf(a.yaw), spec.side))
  const wall = m ? null : cast(w.field, o, way, spec.reach)
  const reach = m?.t ?? wall?.t ?? spec.reach
  const animal = rayWolf(w, o, way, reach, lateFor(w, a))
  const glass = paneBefore(w, o, way, animal?.t ?? reach)
  if (glass) {
    const at = add(o, way, glass.t)
    breakPane(w, glass.pane, at, way)
    w.events.push({ type: 'cut', id: a.id, at, normal: scale(way, -1), dir, surface: 'glass', power: 1 })
  } else if (animal) hitWolf(w, animal, add(o, way, animal.t), dir, spec.damage, a.id)
  else if (m) wound(w, a, m, o, dir, spec.damage)
  else scrape(w, a, o, ahead, dir, spec.reach)
}

function footing(w: World, from: Vec3, to: Vec3): boolean {
  const d = flat(from, to)
  const n = Math.ceil(d / 0.25)
  let y = from[1]
  for (let i = 1; i <= n; i++) {
    const k = i / n
    const floor = floorAt(w.field, from[0] + (to[0] - from[0]) * k, from[2] + (to[2] - from[2]) * k, y)
    if (y - floor > STEP_UP) return false
    y = floor
  }
  return true
}

function open(w: World, a: Actor, s: Stance): boolean {
  const eye = eyeOf(a)
  const chest = partAt(s, 'chest')
  if (!clear(w.field, eye, chest)) return false
  const way = norm(sub(chest, eye))
  return paneBefore(w, eye, way, LUNGE) === null && footing(w, a.pos, s.pos)
}

export function lunge(w: World, a: Actor): [number, number] | null {
  if (a.strike < 0 || a.strike >= BLOWS[a.blow].lands || !a.grounded) return null
  const late = lateFor(w, a)
  let best: Stance | null = null
  let near = LUNGE
  for (const o of w.actors) {
    if (!o.alive || o.side === a.side) continue
    const s = asSeen(w, o, late)
    const d = flat(s.pos, a.pos)
    if (d > near || Math.abs(s.pos[1] - a.pos[1]) > 0.9) continue
    const to = sub(partAt(s, 'chest'), eyeOf(a))
    if (Math.abs(wrap(yawOf(to) - a.yaw)) > AHEAD || Math.abs(pitchOf(to) - a.pitch) > TILT) continue
    near = d
    best = s
  }
  if (!best || !open(w, a, best)) return null
  const speed = clamp((near - STOP) * 14, 0, DASH)
  const k = speed / Math.max(near, 1e-3)
  return [(best.pos[0] - a.pos[0]) * k, (best.pos[2] - a.pos[2]) * k]
}

const after = (a: Actor): Blow => (a.blow === 'slash' ? 'return' : 'slash')

function wished(a: Actor, c: Controls): Blow | null {
  if (!isBlade(gunOf(a).id)) return c.melee ? 'quick' : null
  if (c.aim && a.aim <= 0) return 'stab'
  return c.melee || (c.fire && !a.trigger) ? after(a) : null
}

export function stepStrike(w: World, a: Actor, dt: number): void {
  if (a.strike < 0) return
  const spec = BLOWS[a.blow]
  const was = a.strike
  a.strike += dt
  if (was < spec.lands && a.strike >= spec.lands) land(w, a, spec)
  if (a.strike < spec.time) return
  const next = a.queued
  drop(a)
  if (next) swing(w, a, next)
  else if (a.cycle >= 0) w.events.push({ type: 'cycle', id: a.id })
}

export function stepMelee(w: World, a: Actor, c: Controls, dt: number): void {
  const blade = isBlade(gunOf(a).id)
  const wish = wished(a, c)
  if (a.strike >= 0) {
    if (wish && a.strike > BLOWS[a.blow].time - KEEP) a.queued = wish
  } else if (wish && (!blade || a.draw > READY)) swing(w, a, wish)
  else if (blade && c.fire && a.draw > READY) swing(w, a, after(a))
  stepStrike(w, a, dt)
}
