import { Vector3 } from 'three'
import type { SoldierKind, WeaponId } from '../../sim/kinds.ts'
import type { Team } from '../../sim/level.ts'
import type { SoldierPose } from '../contract.ts'
import { animate, jointOf } from './animator.ts'
import type { Animator } from './animator.ts'
import { ballOf } from './feet.ts'
import { B, LEGS } from './skeleton.ts'

export function stand(
  id: number,
  kind: SoldierKind = 'rifleman',
  team: Team = 0,
  weapon: WeaponId = 'carbine',
): SoldierPose {
  return {
    id,
    team,
    kind,
    weapon,
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    yaw: 0,
    pitch: 0,
    crouch: 0,
    aim: 0,
    sprint: false,
    reload: -1,
    alive: true,
  }
}

export function walk(p: SoldierPose, speed: number, angle: number): SoldierPose {
  const h = p.yaw + angle
  p.vel = [-Math.sin(h) * speed, 0, -Math.cos(h) * speed]
  return p
}

export function advance(p: SoldierPose, dt: number): void {
  p.pos = [p.pos[0] + p.vel[0] * dt, p.pos[1], p.pos[2] + p.vel[2] * dt]
}

interface Slide {
  mean: number
  p95: number
  drift: number
  samples: number
  miss: number
  low: number
}

export function measureSlide(a: Animator, p: SoldierPose, seconds = 3, fps = 60): Slide {
  const dt = 1 / fps
  for (let i = 0; i < fps * 1.5; i++) {
    advance(p, dt)
    animate(a, p, dt)
  }
  const last = [new Vector3(), new Vector3()]
  const start = [new Vector3(), new Vector3()]
  const held = [0, 0]
  const now = new Vector3()
  const slips: number[] = []
  let drift = 0
  let miss = 0
  let low = Infinity
  for (let i = 0; i < fps * seconds; i++) {
    advance(p, dt)
    animate(a, p, dt)
    miss = Math.max(miss, a.held.miss[0], a.held.miss[1])
    for (let k = 0; k < LEGS.length; k++) {
      ballOf(a.rig, a.feet, k, now).applyMatrix4(a.world)
      low = Math.min(low, now.y - a.at.y)
      if (a.pose.down[k] > 0.9) {
        if (held[k] === 0) start[k].copy(now)
        else {
          slips.push(Math.hypot(now.x - last[k].x, now.z - last[k].z) / dt)
          drift = Math.max(drift, Math.hypot(now.x - start[k].x, now.z - start[k].z))
        }
        held[k]++
      } else held[k] = 0
      last[k].copy(now)
    }
  }
  slips.sort((x, y) => x - y)
  const mean = slips.reduce((s, x) => s + x, 0) / Math.max(1, slips.length)
  return {
    mean: Math.round(mean * 1000),
    p95: Math.round((slips[Math.floor(slips.length * 0.95)] ?? 0) * 1000),
    drift: Math.round(drift * 1000),
    samples: slips.length,
    miss: Math.round(miss * 1000),
    low: Math.round(low * 1000),
  }
}

export function drive(p: SoldierPose, speed: number, angle: number, dt: number, grip = 5): void {
  const h = p.yaw + angle
  const k = 1 - Math.exp(-grip * dt)
  p.vel = [p.vel[0] + (-Math.sin(h) * speed - p.vel[0]) * k, 0, p.vel[2] + (-Math.cos(h) * speed - p.vel[2]) * k]
}

const COURSE: readonly (readonly [number, number, number])[] = [
  [0.4, 0, 0],
  [1.4, 4.2, 0],
  [1, 0, 0],
  [1, 2, Math.PI / 2],
  [1, 2, -Math.PI / 2],
  [0.8, 0, 0],
  [1.2, 4.2, 0.6],
  [1, 4.2, -0.6],
  [1, 0, 0],
]

interface Flow {
  jerk: number
  peak: number
  skate: number
  off: number
}

function headZone(p: SoldierPose, out: Vector3): Vector3 {
  const pace = Math.min(1, Math.hypot(p.vel[0], p.vel[2]) / 4) * (1 - p.crouch)
  const fwd = 0.08 + p.crouch * 0.09 + pace * 0.05
  const side = 0.04
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return out.set(
    p.pos[0] + c * side - s * fwd,
    p.pos[1] + 1.61 + (1.07 - 1.61) * p.crouch - pace * 0.06,
    p.pos[2] - s * side - c * fwd,
  )
}

export function measureHead(a: Animator, p: SoldierPose, seconds = 2): number[] {
  const dt = 1 / 60
  const sum = new Vector3()
  const now = new Vector3()
  const zone = new Vector3()
  for (let i = 0; i < 60; i++) {
    advance(p, dt)
    animate(a, p, dt)
  }
  const n = Math.round(seconds * 60)
  for (let i = 0; i < n; i++) {
    advance(p, dt)
    animate(a, p, dt)
    sum.add(jointOf(a, 'head', now).sub(headZone(p, zone)))
  }
  return sum
    .divideScalar(n)
    .toArray()
    .map((x) => Math.round(x * 1000))
}

export function measureFlow(a: Animator, p: SoldierPose): Flow {
  const dt = 1 / 60
  const ids = [B.hips, B.chest, B.head, B.lShin, B.lFoot, B.rShin, B.rFoot, B.lHand, B.rHand]
  const last = ids.map(() => new Vector3())
  const vel = ids.map(() => new Vector3())
  const now = new Vector3()
  const v = new Vector3()
  const zone = new Vector3()
  let jerk = 0
  let peak = 0
  let skate = 0
  let off = 0
  let n = 0
  for (const [seconds, speed, angle] of COURSE)
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      drive(p, speed, angle, dt)
      advance(p, dt)
      animate(a, p, dt)
      ids.forEach((id, j) => {
        now.copy(a.rig.wp[id]).applyMatrix4(a.world)
        v.subVectors(now, last[j]).divideScalar(dt)
        if (n > 1) {
          const k = v.distanceTo(vel[j]) / dt
          jerk += k
          peak = Math.max(peak, k)
          if (
            (id === B.lFoot || id === B.rFoot) &&
            a.pose.down[id === B.lFoot ? 0 : 1] > 0.9 &&
            a.rig.wp[id].y < a.rig.rest[id].y + 0.03
          )
            skate += Math.hypot(v.x, v.z) * dt
        }
        last[j].copy(now)
        vel[j].copy(v)
      })
      off = Math.max(off, jointOf(a, 'head', now).distanceTo(headZone(p, zone)))
      n++
    }
  return {
    jerk: +(jerk / (n * ids.length)).toFixed(1),
    peak: Math.round(peak),
    skate: Math.round(skate * 1000),
    off: Math.round(off * 1000),
  }
}
