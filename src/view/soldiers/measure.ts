import { Vector3 } from 'three'
import type { SoldierKind, WeaponId } from '../../sim/kinds.ts'
import type { Team } from '../../sim/level.ts'
import type { SoldierPose } from '../contract.ts'
import { animate } from './animator.ts'
import type { Animator } from './animator.ts'
import { ballOf } from './feet.ts'
import { LEGS } from './skeleton.ts'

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
