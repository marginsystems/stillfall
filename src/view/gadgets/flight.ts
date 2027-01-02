import { Matrix4, Vector3 } from 'three'
import type { Quaternion } from 'three'
import { clamp, ease, lerp, smooth } from '../arms/spring.ts'

export const LINGER = 6
export const SINK = 0.8
export const BLADE_RADIUS = 0.19
export const HELD_SCALE = 0.15 / BLADE_RADIUS

export const sunk = (rest: number, age: number): number =>
  Math.max(smooth((rest - (LINGER - SINK)) / SINK), smooth((age - 13.4) / 0.6))

export const grown = (age: number): number => lerp(HELD_SCALE, 1, smooth(age / 0.08))

export const heatOf = (live: boolean, dead: number): number => (live ? 1 : Math.exp(-dead * 0.9) * 0.85)

export const trailSpan = (slow: number, saw: boolean): number =>
  saw ? lerp(0.075, 0.05, slow) : lerp(0.07, 0.045, slow)

export const WARN_TRAIL = 0.16

export const looming = (away: number): number => 1 + 1.6 * clamp((away - 3) / 30, 0, 1)

export const warning = (age: number, dead: number): number => smooth(age / 0.12) * Math.exp(-dead * 8)

export const spinRate = (slow: number): number => lerp(34, 70, slow)

export const seedOf = (id: number): number => {
  const x = Math.sin(id * 12.9898 + 4.1) * 43758.5453
  return x - Math.floor(x)
}

interface Crumb {
  at: Vector3
  t: number
  run: number
}

export class Trail {
  readonly crumbs: Crumb[] = []
  run = 0

  push(at: Vector3, t: number, span: number): void {
    const last = this.crumbs[this.crumbs.length - 1]
    if (last) {
      const gap = last.at.distanceTo(at)
      if (gap > 12) {
        this.crumbs.length = 0
        this.crumbs.push({ at: at.clone(), t, run: this.run })
      } else if (gap > 0.12) {
        this.run += gap
        this.crumbs.push({ at: at.clone(), t, run: this.run })
      }
    } else this.crumbs.push({ at: at.clone(), t, run: this.run })
    while (this.crumbs.length > 1 && (t - this.crumbs[1].t > span || this.crumbs.length > 24)) this.crumbs.shift()
  }

  clear(): void {
    this.crumbs.length = 0
    this.run = 0
  }
}

const UP = new Vector3(0, 1, 0)
const x = new Vector3(),
  y = new Vector3(),
  z = new Vector3()
const m = new Matrix4()

function frame(out: Quaternion): Quaternion {
  return out.setFromRotationMatrix(m.makeBasis(x, y, z))
}

export function bladeFrame(dir: Vector3, bank: number, pitch: number, out: Quaternion): Quaternion {
  z.copy(dir).negate().normalize()
  x.crossVectors(UP, z)
  if (x.lengthSq() < 1e-5) x.set(1, 0, 0)
  x.normalize()
  y.crossVectors(z, x)
  x.applyAxisAngle(z, bank)
  y.applyAxisAngle(z, bank)
  y.applyAxisAngle(x, pitch)
  z.applyAxisAngle(x, pitch)
  return frame(out)
}

export function tumbleFrame(dir: Vector3, cant: number, angle: number, twist: number, out: Quaternion): Quaternion {
  z.crossVectors(dir, UP)
  if (z.lengthSq() < 1e-5) z.set(1, 0, 0)
  z.normalize().applyAxisAngle(dir, cant)
  y.crossVectors(z, dir).normalize().applyAxisAngle(z, -angle)
  x.crossVectors(y, z)
  x.applyAxisAngle(y, twist)
  z.applyAxisAngle(y, twist)
  return frame(out)
}

export function restFrame(yaw: number, flat: 'y' | 'z', out: Quaternion): Quaternion {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  if (flat === 'y') return out.setFromAxisAngle(UP, yaw)
  y.set(c, 0, s)
  z.copy(UP)
  x.crossVectors(y, z)
  return frame(out)
}

export interface Tumble {
  angle: number
  rate: number
  cant: number
  settle: number
  dead: number
  yaw: number
  wobble: number
  heading: Vector3
  last: Vector3
}

export function createTumble(id: number, vel: Vector3): Tumble {
  const s = seedOf(id)
  const heading = vel.clone().normalize()
  return {
    angle: 0.6 + s,
    rate: 17 + s * 7,
    cant: (s < 0.5 ? -1 : 1) * (0.7 + s * 0.5),
    settle: 0,
    dead: 0,
    yaw: Math.atan2(heading.z, heading.x) + (s - 0.5) * 1.5,
    wobble: 0,
    heading,
    last: heading.clone(),
  }
}

export function stepTumble(t: Tumble, vel: Vector3, live: boolean, rest: number, dt: number): boolean {
  const speed = vel.length()
  let turned = false
  if (speed > 0.5) {
    x.copy(vel).divideScalar(speed)
    if (live && x.dot(t.last) < 0.8) {
      turned = true
      t.wobble = 1
      t.cant = -t.cant
    }
    t.last.copy(x)
    if (live || Math.hypot(x.x, x.z) > 0.3) t.heading.copy(x)
  }
  if (!live) {
    t.dead += dt
    t.rate = ease(t.rate, clamp(speed * 1.6, 0, 14), 6, dt)
  }
  t.wobble = ease(t.wobble, 0, 5, dt)
  if (rest > 0) {
    t.rate = 0
    t.settle = Math.min(1, Math.max(t.settle + dt * 7, rest * 7))
  }
  t.angle += t.rate * dt
  return turned
}
