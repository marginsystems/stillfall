import { eyeOf, muzzleOf, partAt } from '../sim/body.ts'
import { createBrain } from '../sim/bots.ts'
import { blocked, clear, indoors } from '../sim/collide.ts'
import { launch, lead } from '../sim/combat.ts'
import type { Part } from '../sim/kinds.ts'
import type { Vec3 } from '../sim/level.ts'
import { locate, pointOf } from '../sim/nav.ts'
import { idle } from '../sim/player.ts'
import type { Actor, Bullet, Controls, World } from '../sim/types.ts'
import { add, clamp, dist, flat, heading, norm, pitchOf, rightOf, sub, up, wrap, yawOf } from '../sim/vec.ts'
import { WEAPONS } from '../sim/weapons.ts'
import { place } from '../sim/world.ts'

export interface Lane {
  from: Vec3
  to: Vec3
}

export const foes = (w: World): Actor[] => w.actors.filter((a) => a.team !== w.player.team && a.kind !== 'warden')
export const friends = (w: World): Actor[] => w.actors.filter((a) => a.team === w.player.team && !a.human)

export function ground(w: World, p: Vec3): Vec3 {
  const n = locate(w.nav, p, 16)
  if (n < 0) return p
  const q = pointOf(w.nav, n)
  return Math.abs(q[1] - p[1]) < 0.3 && !blocked(w.field, p[0], q[1], p[2], 0.36, 1.7) ? [p[0], q[1], p[2]] : q
}

export function put(w: World, a: Actor, at: Vec3, yaw: number): void {
  const slot = a.slot
  if (!a.human) a.id = w.nextId++
  place(w, a, { at: ground(w, at), yaw, team: a.team })
  a.slot = a.human ? slot : 0
  a.shield = 0
  a.draw = 1
  a.cool = 0
}

export function stand(w: World, a: Actor, at: Vec3, toward: Vec3, aim = 0.3): void {
  put(w, a, at, yawOf(sub(toward, at)))
  a.brain = createBrain(0.6)
  a.brain.anchor = [...a.pos]
  a.brain.mode = 'hold'
  a.brain.script = { to: null, speed: 0, face: up(toward, 1.4), aim, sprint: false }
  a.aim = aim
}

export function send(a: Actor, to: Vec3 | null, speed = 4.2, free = true): void {
  const s = a.brain.script
  if (!s) return
  s.to = to
  s.speed = speed
  s.sprint = speed > 5
  if (free) {
    s.face = null
    s.aim = 0
  }
}

export function watch(a: Actor, at: Vec3, aim = 1): void {
  const s = a.brain.script
  if (!s) return
  s.face = at
  s.aim = aim
}

export function equip(w: World, slot: number): void {
  const p = w.player
  p.slot = slot
  p.draw = 1
  p.reload = p.cycle = -1
  p.cool = 0
  p.guns[slot].ammo = WEAPONS[p.guns[slot].id].mag
}

export function banish(w: World, keep: Actor[]): void {
  w.actors = w.actors.filter((a) => a.human || keep.includes(a))
  w.bullets = []
  w.panes.fill(0)
  for (const h of w.hazards) Object.assign(h, { health: 40, fuse: -1, by: -1, back: 0 })
}

export function sightline(w: World, from: Vec3, yaw: number, range: number, spread = 0.5): Vec3 | null {
  for (let k = 0; k < 60; k++) {
    const r = range * (1 - (k % 6) * 0.08)
    const a = yaw + (((k * 7) % 13) / 6 - 1) * spread
    const p = ground(w, add(from, heading(a), r))
    if (Math.abs(p[1] - from[1]) > 4 && k < 40) continue
    if (sees(w, from, p)) return p
  }
  return null
}

export function sees(w: World, from: Vec3, to: Vec3): boolean {
  const eye = up(from, 1.64)
  return clear(w.field, eye, up(to, 1.3)) && clear(w.field, eye, up(to, 1.6)) && clear(w.field, eye, up(to, 0.9))
}

export function lane(w: World, range: number, want?: Lane): Lane {
  if (want) {
    const l = { from: ground(w, want.from), to: ground(w, want.to) }
    if (flat(l.from, want.from) < 2 && flat(l.to, want.to) < 2 && sees(w, l.from, l.to)) return l
  }
  const { at, yaw } = w.level.opening
  const starts: [Vec3, number][] = [[at, yaw]]
  for (const s of w.level.spots) if (s.kind !== 'cover') starts.push([s.at, s.yaw])
  for (const [from, y] of starts) {
    const g = ground(w, from)
    for (let i = 0; i < 8; i++) {
      const to = sightline(w, g, y + i * 0.8, range, 0.4)
      if (to && flat(to, g) > range * 0.6) return { from: g, to }
      if (from !== at && i > 2) break
    }
  }
  return { from: ground(w, at), to: ground(w, add(at, heading(yaw), range)) }
}

export function beside(w: World, l: Lane, along: number, side: number): Vec3 {
  const d = norm([l.to[0] - l.from[0], 0, l.to[2] - l.from[2]])
  const r = rightOf(yawOf(d))
  const p = add(add(l.from, d, along), r, side)
  p[1] = along > flat(l.from, l.to) / 2 ? l.to[1] : l.from[1]
  return ground(w, p)
}

export function open(w: World, l: Lane, along: number, side: number): Vec3 {
  for (const k of [1, 0.7, -1, 0.4, -0.6, 0]) {
    const p = beside(w, l, along, side * k)
    if (sees(w, l.from, p) && Math.abs(p[1] - l.from[1]) < 0.5) return p
  }
  return beside(w, l, along, 0)
}

export function volley(w: World, a: Actor, spread = 0.03, at?: Vec3): Bullet | null {
  if (!a.alive) return null
  a.guns[0].ammo = 30
  const from = muzzleOf(a)
  return launch(w, a, at ? norm(sub(at, from)) : lead(from, w.player, 'chest', a.guns[0].id), spread)
}

export const mark = (a: Actor, part: Part = 'chest'): Vec3 => partAt(a, part)

export function aimLead(w: World, a: Actor, part: Part): Vec3 {
  const e = eyeOf(w.player)
  const d = lead(e, a, part, w.player.guns[w.player.slot].id)
  return add(e, d, dist(e, mark(a, part)))
}

export interface Aimer {
  c: Controls
  at(w: World, target: Vec3, rate: number, dt: number): number
}

export function aimer(yaw: number, pitch = 0): Aimer {
  const c = idle(yaw, pitch)
  let vy = 0
  let vp = 0
  let ly = NaN
  let lp = NaN
  return {
    c,
    at(w, target, rate, dt) {
      const d = norm(sub(target, eyeOf(w.player)))
      const ty = yawOf(d)
      const tp = pitchOf(d)
      const fy = wrap(ty - ly)
      const fp = tp - lp
      if (Math.abs(fy) < 0.03 && Math.abs(fp) < 0.03) {
        c.yaw = wrap(c.yaw + fy)
        c.pitch += fp
      }
      ly = ty
      lp = tp
      const ey = wrap(ty - c.yaw)
      const ep = tp - w.player.recoil - c.pitch
      const k = 1 - Math.exp(-16 * dt)
      vy += (clamp(ey * rate, -6, 6) - vy) * k
      vp += (clamp(ep * rate, -6, 6) - vp) * k
      c.yaw = wrap(c.yaw + vy * dt)
      c.pitch += vp * dt
      return Math.hypot(ey, ep)
    },
  }
}

export function glassLane(w: World, prefer?: Vec3): Lane | null {
  let best: Lane | null = null
  let top = -Infinity
  for (const p of w.level.panes) {
    const n: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)]
    for (const s of [1, -1]) {
      const inside = ground(w, [p.c[0] - n[0] * s * 1.6, p.c[1] - 1.8, p.c[2] - n[2] * s * 1.6])
      if (!indoors(w.level, up(inside, 1)) || flat(inside, p.c) > 3.5) continue
      for (const r of [30, 26, 34, 22]) {
        for (const skew of [0, 0.2, -0.2, 0.4, -0.4]) {
          const dir = heading(p.yaw + (s > 0 ? Math.PI : 0) + skew)
          const out = ground(w, [p.c[0] + dir[0] * r, 0, p.c[2] + dir[2] * r])
          if (indoors(w.level, up(out, 1))) continue
          const eye = up(out, 1.64)
          const head = up(inside, 1.6)
          if (!clear(w.field, eye, head) || !clear(w.field, eye, up(inside, 1.35))) continue
          const to = norm(sub(head, eye))
          const k = (p.c[0] - eye[0]) * n[0] + (p.c[2] - eye[2]) * n[2]
          const dn = to[0] * n[0] + to[2] * n[2]
          const hit = add(eye, to, k / dn)
          const u = (hit[0] - p.c[0]) * n[2] - (hit[2] - p.c[2]) * n[0]
          if (Math.abs(u) > p.w / 2 - 0.3 || Math.abs(hit[1] - p.c[1]) > p.h / 2 - 0.25) continue
          const score = r * 0.3 + p.w * 5 - Math.abs(skew) * 10 - (prefer ? dist(prefer, p.c) * 5 : 0)
          if (score > top) {
            top = score
            best = { from: out, to: inside }
          }
        }
      }
    }
  }
  return best
}
