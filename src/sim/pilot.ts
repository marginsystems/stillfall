import { eyeOf, gunOf, partAt } from './body.ts'
import { sees } from './bots.ts'
import { clear } from './collide.ts'
import { lead } from './combat.ts'
import type { Part } from './kinds.ts'
import type { Vec3 } from './level.ts'
import { findPath } from './nav.ts'
import { idle } from './player.ts'
import { between, rand } from './random.ts'
import type { Seeded } from './random.ts'
import type { Actor, Controls, World } from './types.ts'
import { clamp, dist, dot, flat, heading, norm, pitchOf, sub, wrap, yawOf } from './vec.ts'
import { WEAPONS } from './weapons.ts'

export interface Pilot extends Seeded {
  c: Controls
  target: number
  part: Part
  path: Vec3[]
  think: number
  lock: number
  strafe: number
  strafeFor: number
  burst: number
  rest: number
  repath: number
  vyaw: number
  vpitch: number
  aggression: number
  useSlow: boolean
  prefer: number
  wander: Vec3 | null
  stuck: number
  anchor: Vec3
}

export function createPilot(seed = 7): Pilot {
  return {
    seed,
    c: idle(),
    target: -1,
    part: 'chest',
    path: [],
    think: 0,
    lock: 0,
    strafe: 1,
    strafeFor: 0,
    burst: 0,
    rest: 0,
    repath: 0,
    vyaw: 0,
    vpitch: 0,
    aggression: 1,
    useSlow: true,
    prefer: -1,
    wander: null,
    stuck: 0,
    anchor: [0, 0, 0],
  }
}

function seek(w: World, k: Pilot): Actor | undefined {
  const p = w.player
  let best: Actor | undefined
  let top = Infinity
  const f = heading(p.yaw)
  for (const o of w.actors) {
    if (!o.alive || o.side === p.side) continue
    const d = dist(o.pos, p.pos)
    if (d > 140) continue
    const s = d * (1.6 - dot(f, norm(sub(o.pos, p.pos))) * 0.6) - (o.id === k.target ? 15 : 0)
    if (s < top && sees(w, p, o)) {
      top = s
      best = o
    }
  }
  return best
}

function steer(k: Pilot, yaw: number, pitch: number, rate: number, dt: number): number {
  const ey = wrap(yaw - k.c.yaw)
  const ep = pitch - k.c.pitch
  const cap = 7
  k.vyaw += (clamp(ey * rate, -cap, cap) - k.vyaw) * (1 - Math.exp(-18 * dt))
  k.vpitch += (clamp(ep * rate, -cap, cap) - k.vpitch) * (1 - Math.exp(-18 * dt))
  k.c.yaw = wrap(k.c.yaw + k.vyaw * dt)
  k.c.pitch = clamp(k.c.pitch + k.vpitch * dt, -1.4, 1.4)
  return Math.hypot(ey, ep)
}

export function pilot(w: World, k: Pilot, dt: number): Controls {
  const p = w.player
  const c = k.c
  const wasFire = c.fire
  Object.assign(c, { fire: false, jump: false, reload: false, slow: false, hold: false, slot: -1, swap: 0 })
  c.forward = c.right = 0
  c.sprint = c.crouch = false
  if (!p.alive || p.shield > 2.45) {
    c.yaw = p.yaw
    c.pitch = p.pitch
    c.aim = false
    k.path = []
    k.target = -1
    k.vyaw = k.vpitch = 0
    if (!p.alive) return c
  }
  if (w.cinema) {
    c.yaw = p.yaw
    c.pitch = p.pitch
    return c
  }
  k.think -= dt
  k.repath -= dt
  k.strafeFor -= dt
  k.rest -= dt
  let t = w.actors.find((a) => a.id === k.target && a.alive)
  if (k.think <= 0) {
    k.think = 0.2
    const n = seek(w, k)
    if (n?.id !== t?.id) {
      k.target = n?.id ?? -1
      k.lock = 0
      k.part = rand(k) < 0.55 ? 'head' : 'chest'
      t = n
    }
  }
  const g = gunOf(p)
  if (t) {
    k.lock += dt
    const d = dist(p.pos, t.pos)
    const want = k.prefer >= 0 ? k.prefer : d > 28 ? 0 : d < 16 ? 1 : p.slot === 2 ? 1 : p.slot
    const usable = p.guns[want].ammo + p.guns[want].reserve > 0 ? want : 2
    if (usable !== p.slot && k.lock < 0.5) c.slot = usable
    const e = eyeOf(p)
    let part: Part = t.kind === 'warden' ? 'head' : k.part
    if (!clear(w.field, e, partAt(t, part))) part = part === 'head' ? 'chest' : 'head'
    const dir = lead(e, t, part, g.id)
    const err = steer(k, yawOf(dir), pitchOf(dir) - p.recoil, g.id === 'sniper' ? 9 : 11, dt)
    c.aim = g.id === 'sniper' ? d > 10 : d > 9
    const tol = Math.max(0.004, (g.id === 'sniper' ? 0.12 : 0.3) / d)
    const settled = k.lock > (g.id === 'sniper' ? 0.55 : 0.3) / k.aggression && (!c.aim || p.aim > 0.9)
    if (settled && err < tol * 1.5) {
      if (WEAPONS[g.id].auto) {
        if (k.rest <= 0) {
          c.fire = true
          k.burst += dt
          if (k.burst > (d > 25 ? 0.35 : 0.8)) {
            k.burst = 0
            k.rest = between(k, 0.15, 0.35)
          }
        }
      } else c.fire = !wasFire
    }
    if (k.useSlow && !w.slowing && w.charge > 0.6 && d < 45 && k.lock > 0.1 && rand(k) < 0.08) c.slow = true
    if (g.id !== 'sniper') {
      if (k.strafeFor <= 0) {
        k.strafeFor = between(k, 0.7, 1.6)
        k.strafe = rand(k) < 0.5 ? -1 : 1
      }
      c.right = k.strafe * 0.7
      c.forward = d > 20 ? 0.6 : d < 6 ? -0.5 : 0
    }
    k.path = []
    return c
  }
  c.aim = false
  if (w.slowing && w.charge < 0.5) c.slow = true
  if (g.ammo < (g.id === 'sniper' ? 2 : 12) && g.reserve > 0) c.reload = true
  if (k.repath <= 0 || !k.path.length) {
    if (k.repath <= 0) {
      k.repath = 3
      let goal = k.wander
      if (!goal) {
        let best = Infinity
        for (const o of w.actors) {
          if (!o.alive || o.side === p.side) continue
          const d = dist(o.pos, p.pos)
          if (d < best) {
            best = d
            goal = o.pos
          }
        }
      }
      if (goal) k.path = findPath(w.nav, p.pos, goal)
    }
  }
  while (k.path.length && flat(k.path[0], p.pos) < 0.6) k.path.shift()
  if (k.path.length) {
    const to = sub(k.path[0], p.pos)
    const yaw = yawOf(to)
    steer(k, yaw, 0, 5, dt)
    const off = wrap(yaw - c.yaw)
    c.forward = Math.cos(off)
    c.right = -Math.sin(off)
    c.sprint = Math.abs(off) < 0.4 && flat(k.path[k.path.length - 1], p.pos) > 18
    k.stuck += dt
    if (k.stuck > 1.5) {
      if (flat(k.anchor, p.pos) < 0.8) {
        c.jump = true
        k.repath = 0
      }
      k.stuck = 0
      k.anchor = [p.pos[0], p.pos[1], p.pos[2]]
    }
  }
  return c
}
