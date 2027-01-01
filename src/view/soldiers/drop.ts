import { Quaternion, Vector3 } from 'three'
import { damp } from './ease.ts'
import type { GunSpec } from './hold.ts'

export interface Dropped {
  pos: Vector3
  q: Quaternion
  vel: Vector3
  spin: Vector3
  rest: Quaternion
  floor: number
  t: number
  landed: boolean
  still: boolean
}

const f = new Vector3()
const x = new Vector3()
const dq = new Quaternion()
const UP = new Vector3(0, 1, 0)

function resting(q: Quaternion, out: Quaternion): Quaternion {
  f.set(0, 0, 1).applyQuaternion(q)
  f.y = 0
  if (f.lengthSq() < 1e-4) f.set(0, 0, 1)
  f.normalize()
  x.set(1, 0, 0).applyQuaternion(q)
  const side = x.y >= 0 ? 1 : -1
  const yaw = Math.atan2(f.x, f.z)
  return out.setFromAxisAngle(UP, yaw).multiply(dq.setFromAxisAngle(f.set(0, 0, 1), (side * Math.PI) / 2))
}

export function drop(pos: Vector3, q: Quaternion, vel: Vector3, floor: number, chance: number): Dropped {
  const d: Dropped = {
    pos: pos.clone(),
    q: q.clone(),
    vel: vel.clone(),
    spin: new Vector3(2 + chance * 3, (chance - 0.5) * 4, (chance - 0.5) * 6),
    rest: new Quaternion(),
    floor,
    t: 0,
    landed: false,
    still: false,
  }
  resting(q, d.rest)
  return d
}

const height = (spec: GunSpec, d: Dropped): number => {
  x.set(1, 0, 0).applyQuaternion(d.rest)
  return d.floor + (x.y > 0 ? -spec.lo.x : spec.hi.x) * 0.8 + 0.005
}

export function fall(d: Dropped, spec: GunSpec, dt: number): void {
  if (d.still || dt <= 0) return
  d.t += dt
  const ground = height(spec, d)
  if (!d.landed) {
    d.vel.y -= 9.81 * dt
    d.pos.addScaledVector(d.vel, dt)
    const s = d.spin.length()
    if (s > 0) d.q.premultiply(dq.setFromAxisAngle(f.copy(d.spin).divideScalar(s), s * dt))
    const tilt = f.set(0, 0, 1).applyQuaternion(d.q).y
    const tip = tilt < 0 ? -tilt * spec.hi.z : -tilt * spec.lo.z
    if (tip > 0.1 && d.pos.y - tip < d.floor) {
      d.pos.y = d.floor + tip
      resting(d.q, d.rest)
      d.landed = true
      d.vel.set(d.vel.x * 0.4, 0, d.vel.z * 0.4)
      return
    }
    if (d.pos.y <= ground) {
      d.pos.y = ground
      resting(d.q, d.rest)
      if (d.vel.y < -2) {
        d.vel.y *= -0.22
        d.vel.x *= 0.5
        d.vel.z *= 0.5
        d.spin.multiplyScalar(0.3)
      } else {
        d.landed = true
        d.vel.y = 0
      }
    }
    return
  }
  d.vel.multiplyScalar(1 - damp(8, dt))
  d.pos.addScaledVector(d.vel, dt)
  d.q.slerp(d.rest, damp(12, dt))
  const tilt = f.set(0, 0, 1).applyQuaternion(d.q).y
  d.pos.y = Math.max(ground, d.floor + (tilt < 0 ? -tilt * spec.hi.z : -tilt * spec.lo.z))
  if (d.vel.lengthSq() < 1e-4 && d.q.angleTo(d.rest) < 0.01) {
    d.q.copy(d.rest)
    d.pos.y = ground
    d.still = true
  }
}
