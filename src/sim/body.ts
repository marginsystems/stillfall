import { BRUSH, ceilingAt, floorAt, floorSurface, push, RADIUS, STEP_UP } from './collide.ts'
import type { Part } from './kinds.ts'
import type { Vec3 } from './level.ts'
import type { Actor, Gun, Stance, World } from './types.ts'
import { damp, heading, lerp3, mix, rightOf, yawOf } from './vec.ts'

export const GRAVITY = 9.81
export const sizeOf = (a: Stance): number => (a.kind === 'warden' ? 1.22 : 1)
export const STANDING = 1.8
const heightOf = (a: Stance): number => mix(STANDING, 1.25, a.crouch) * sizeOf(a)
export const eyeHeight = (crouch: number, low = 0): number => mix(mix(1.64, 1.08, crouch), 0.84, low)
export const eyeOf = (a: Stance): Vec3 => [a.pos[0], a.pos[1] + eyeHeight(a.crouch, a.low) * sizeOf(a), a.pos[2]]
export const gunOf = (a: Actor): Gun => a.guns[a.slot]

interface Zone {
  part: Part
  y: number
  low: number
  side: number
  fwd: number
  r: number
  tall: number
  slid: [y: number, side: number, along: number]
}

const ZONES: Zone[] = [
  { part: 'head', y: 1.61, low: 1.07, side: 0.04, fwd: 0.08, r: 0.14, tall: 0.03, slid: [0.77, -0.05, -0.35] },
  { part: 'chest', y: 1.31, low: 0.77, side: 0.02, fwd: 0.03, r: 0.2, tall: 0.1, slid: [0.5, -0.09, -0.36] },
  { part: 'gut', y: 1.03, low: 0.52, side: 0, fwd: 0.02, r: 0.19, tall: 0.07, slid: [0.28, -0.03, -0.2] },
  { part: 'arm', y: 1.26, low: 0.74, side: 0.2, fwd: 0, r: 0.075, tall: 0.12, slid: [0.5, 0.14, -0.42] },
  { part: 'arm', y: 1.26, low: 0.73, side: -0.16, fwd: 0.22, r: 0.075, tall: 0.1, slid: [0.53, -0.24, -0.18] },
  { part: 'leg', y: 0.48, low: 0.28, side: 0.11, fwd: 0, r: 0.1, tall: 0.36, slid: [0.14, 0.24, 0.06] },
  { part: 'leg', y: 0.48, low: 0.28, side: -0.1, fwd: 0.1, r: 0.1, tall: 0.36, slid: [0.24, -0.09, 0.45] },
]
const PACK: Zone = {
  part: 'pack',
  y: 1.34,
  low: 0.86,
  side: -0.1,
  fwd: -0.26,
  r: 0.25,
  tall: 0.14,
  slid: [0.5, -0.09, -0.62],
}

function zoneAt(a: Stance, z: Zone): Vec3 {
  const s = sizeOf(a)
  const f = heading(a.yaw)
  const r = rightOf(a.yaw)
  const upper = z.part !== 'leg'
  const pace = upper ? Math.min(1, Math.hypot(a.vel[0], a.vel[2]) / 4) * (1 - a.crouch) : 0
  const lean = z.fwd + (z.part === 'head' ? a.crouch * 0.09 + pace * 0.05 : z.part === 'chest' ? a.crouch * 0.04 : 0)
  const at: Vec3 = [
    a.pos[0] + (r[0] * z.side + f[0] * lean) * s,
    a.pos[1] + (mix(z.y, z.low, a.crouch) - pace * 0.06) * s,
    a.pos[2] + (r[2] * z.side + f[2] * lean) * s,
  ]
  return a.low ? lerp3(at, slidAt(a, z), a.low) : at
}

function slidAt(a: Stance, { slid: [y, side, along] }: Zone): Vec3 {
  const way = Math.hypot(a.vel[0], a.vel[2]) > 0.5 ? yawOf(a.vel) : a.yaw
  const f = heading(way)
  const r = rightOf(way)
  const s = sizeOf(a)
  return [a.pos[0] + (r[0] * side + f[0] * along) * s, a.pos[1] + y * s, a.pos[2] + (r[2] * side + f[2] * along) * s]
}

export function partAt(a: Stance, part: Part): Vec3 {
  return zoneAt(a, part === 'pack' ? PACK : (ZONES.find((z) => z.part === part) ?? ZONES[1]))
}

interface BodyHit {
  t: number
  part: Part
}

function rayCapsule(c: Vec3, r: number, tall: number, o: Vec3, d: Vec3, max: number): number {
  const ox = o[0] - c[0]
  const oy = o[1] - c[1]
  const oz = o[2] - c[2]
  const along = -(ox * d[0] + oy * d[1] + oz * d[2])
  if (along < -r - tall || along > max + r + tall) return -1
  const y = Math.max(-tall, Math.min(tall, oy + d[1] * along))
  const qy = oy - y
  const b = ox * d[0] + qy * d[1] + oz * d[2]
  const q = b * b - (ox * ox + qy * qy + oz * oz - r * r)
  if (q < 0) return -1
  const t = -b - Math.sqrt(q)
  if (t > max || t < -r) return -1
  return Math.max(0, t)
}

export function rayBody(a: Stance, o: Vec3, d: Vec3, max: number, slack = 1): BodyHit | null {
  const s = sizeOf(a)
  const cx = a.pos[0] - o[0]
  const cy = a.pos[1] + 0.9 * s - o[1]
  const cz = a.pos[2] - o[2]
  const along = cx * d[0] + cy * d[1] + cz * d[2]
  const reach = 1.4 * s * slack
  if (along < -reach || along > max + reach) return null
  if (cx * cx + cy * cy + cz * cz - along * along > reach * reach) return null
  let best: BodyHit | null = null
  let rank = Infinity
  const count = ZONES.length + (a.kind === 'warden' ? 1 : 0)
  for (let i = 0; i < count; i++) {
    const z = i < ZONES.length ? ZONES[i] : PACK
    const tall = z.part === 'leg' ? z.tall * mix(mix(1, 0.6, a.crouch), 0.1, a.low ?? 0) : z.tall
    const t = rayCapsule(zoneAt(a, z), z.r * s * slack, tall * s, o, d, max)
    if (t < 0) continue
    const score = t - (z.part === 'head' || z.part === 'pack' ? 0.12 : z.part === 'arm' ? -0.15 : 0)
    if (score < rank) {
      rank = score
      best = { t, part: z.part }
    }
  }
  return best
}

export function muzzleOf(a: Actor): Vec3 {
  const e = eyeOf(a)
  const f = heading(a.yaw, a.pitch)
  const r = rightOf(a.yaw)
  const side = a.human ? 0.12 * (1 - a.aim) : 0.05 * sizeOf(a)
  const drop = a.human ? 0.1 * (1 - a.aim) + 0.04 : (a.kind === 'warden' ? 0.3 : 0.23) * sizeOf(a)
  const out = a.human ? 0.7 : (a.kind === 'warden' ? 0.82 : 0.74) * sizeOf(a)
  return [e[0] + f[0] * out + r[0] * side, e[1] + f[1] * out - drop, e[2] + f[2] * out + r[2] * side]
}

const fits = (w: World, a: Actor, top: number): boolean =>
  top <= a.pos[1] || ceilingAt(w.field, a.pos[0], top, a.pos[2]) - top >= heightOf(a) - BRUSH

export function walk(w: World, a: Actor, wx: number, wz: number, grip: number, dt: number): void {
  const g = a.grounded ? grip : grip * 0.15
  a.vel[0] = damp(a.vel[0], wx, g, dt)
  a.vel[2] = damp(a.vel[2], wz, g, dt)
  const x0 = a.pos[0]
  const z0 = a.pos[2]
  a.pos[0] += a.vel[0] * dt
  a.pos[2] += a.vel[2] * dt
  const r = RADIUS * (a.kind === 'warden' ? 1.1 : 1)
  push(w.field, a.pos, r, heightOf(a))
  for (let i = 0; i < w.hazards.length; i++) {
    if (w.hazards[i].health <= 0) continue
    const h = w.level.hazards[i]
    if (a.pos[1] > h.at[1] + h.h || a.pos[1] + 1.5 < h.at[1]) continue
    const dx = a.pos[0] - h.at[0]
    const dz = a.pos[2] - h.at[2]
    const d = Math.hypot(dx, dz)
    const min = h.r + r
    if (d < min && d > 1e-5) {
      a.pos[0] = h.at[0] + (dx / d) * min
      a.pos[2] = h.at[2] + (dz / d) * min
    }
  }
  let floor = floorAt(w.field, a.pos[0], a.pos[2], a.pos[1])
  if (!fits(w, a, floor)) {
    a.pos[0] = x0
    a.pos[2] = z0
    floor = floorAt(w.field, x0, z0, a.pos[1])
    if (!fits(w, a, floor)) floor = floorAt(w.field, x0, z0, a.pos[1] - STEP_UP + 0.01)
  }
  if (a.grounded && a.vel[1] <= 0 && a.pos[1] - floor <= STEP_UP) {
    a.pos[1] = floor
    a.vel[1] = 0
  } else {
    a.grounded = false
    a.vel[1] -= GRAVITY * 1.6 * dt
    a.pos[1] += a.vel[1] * dt
    if (a.vel[1] > 0) {
      const roof = ceilingAt(w.field, a.pos[0], a.pos[1], a.pos[2])
      if (a.pos[1] + heightOf(a) > roof) {
        a.pos[1] = Math.max(floor, roof - heightOf(a))
        a.vel[1] = 0
      }
    }
    if (a.pos[1] <= floor) {
      if (a.vel[1] < -4) w.events.push({ type: 'land', id: a.id, loud: Math.min(1, -a.vel[1] / 12) })
      a.pos[1] = floor
      a.vel[1] = 0
      a.grounded = true
    }
  }
  const moved = Math.hypot(a.pos[0] - x0, a.pos[2] - z0)
  if (dt > 0 && moved < Math.hypot(a.vel[0], a.vel[2]) * dt * 0.98) {
    a.vel[0] = (a.pos[0] - x0) / dt
    a.vel[2] = (a.pos[2] - z0) / dt
  }
  if (a.grounded && a.low <= 0.5) {
    a.stride += moved
    const pace = Math.hypot(a.vel[0], a.vel[2])
    const stride = pace > 5 ? 2.1 : pace > 3 ? 1.6 : 1.1
    if (a.stride > stride) {
      a.stride = 0
      w.events.push({
        type: 'step',
        id: a.id,
        at: [a.pos[0], a.pos[1], a.pos[2]],
        surface: floorSurface(w.field, a.pos[0], a.pos[1], a.pos[2]),
        loud: Math.min(1, pace / 6) * (1 - a.crouch * 0.6),
      })
    }
  }
}
