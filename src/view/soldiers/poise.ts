import { Quaternion, Vector3 } from 'three'
import { clamp, damp, follow, hash, lerp, spring, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { shiftHips } from './feet.ts'
import type { Pose } from './motion.ts'
import { turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { B, SPINE, UPPER_END } from './skeleton.ts'

export interface Poise {
  vx: number
  vz: number
  ax: number
  az: number
  leanX: Spring
  leanZ: Spring
  sink: Spring
  lag: Spring
  look: Spring
  lead: Spring
  facing: number
  clock: number
  seed: number
  primed: boolean
}

export interface Stance {
  vx: number
  vz: number
  facing: number
  ahead: number
  aim: number
  move: number
  crouch: number
  free: number
  heft: number
}

export const makePoise = (id: number): Poise => ({
  vx: 0,
  vz: 0,
  ax: 0,
  az: 0,
  leanX: spring(),
  leanZ: spring(),
  sink: spring(),
  lag: spring(),
  look: spring(),
  lead: spring(),
  facing: 0,
  clock: hash(id + 11) * 50,
  seed: id,
  primed: false,
})

const q = new Quaternion()
const axis = new Vector3()
const by = new Vector3()
const UP = new Vector3(0, 1, 0)

function tilt(rig: Rig, pose: Pose, bone: number, x: number, z: number, share: number): void {
  const a = Math.hypot(x, z)
  if (a < 1e-5) return
  axis.set(z / a, 0, -x / a)
  turnBone(rig, pose, bone, q.setFromAxisAngle(axis, a * share), UPPER_END)
}

function twist(rig: Rig, pose: Pose, bone: number, a: number): void {
  if (Math.abs(a) > 1e-5) turnBone(rig, pose, bone, q.setFromAxisAngle(UP, a), UPPER_END)
}

function glance(seed: number, t: number): number {
  const slot = Math.floor(t / 2.6)
  const h = hash(seed * 131 + slot)
  return h < 0.3 ? 0 : (hash(seed * 71 + slot * 7) - 0.5) * 1.1
}

export function poise(p: Poise, rig: Rig, pose: Pose, s: Stance, dt: number): void {
  if (!p.primed) {
    p.vx = s.vx
    p.vz = s.vz
    p.facing = s.facing
    p.primed = true
  }
  if (dt > 1e-5) {
    const k = damp(12, dt)
    const nx = lerp(p.vx, s.vx, k)
    const nz = lerp(p.vz, s.vz, k)
    p.ax = lerp(p.ax, clamp((nx - p.vx) / dt, -14, 14), damp(8, dt))
    p.az = lerp(p.az, clamp((nz - p.vz) / dt, -14, 14), damp(8, dt))
    p.vx = nx
    p.vz = nz
  }
  const c = Math.cos(s.facing)
  const n = Math.sin(s.facing)
  const lx = -(p.ax * c - p.az * n)
  const lz = -(p.ax * n + p.az * c)
  const gain = 0.018 * lerp(1, 0.5, s.aim) * lerp(1, 0.5, s.crouch) * lerp(0.6, 1, s.heft)
  let tx = lx * gain
  let tz = lz * gain
  const m = Math.hypot(tx, tz)
  const most = lerp(0.16, 0.08, s.aim)
  if (m > most) {
    tx *= most / m
    tz *= most / m
  }
  const x = follow(p.leanX, tx, 0.09, dt)
  const z = follow(p.leanZ, tz, 0.09, dt)
  const speed = Math.hypot(s.vx, s.vz)
  const brake = speed > 0.2 ? Math.max(0, -(p.ax * s.vx + p.az * s.vz) / speed) : 0
  const sink = follow(p.sink, clamp(brake * 0.004, 0, 0.035), 0.1, dt)

  const reach = 0.62 * rig.scale
  by.set(-x * reach * 0.7, -sink * rig.scale, -z * reach * 0.7)
  shiftHips(rig, pose, by)
  for (const i of SPINE) tilt(rig, pose, i, x, z, 1 / 3)

  p.clock += dt
  const t = p.clock
  const calm = (1 - s.move * 0.6) * (1 - s.free)
  const breath = Math.sin(t * 1.7) * 0.012 * calm * lerp(1, 0.4, s.aim)
  tilt(rig, pose, B.spine1, 0, -breath, 1)
  tilt(rig, pose, B.chest, 0, -breath, 1)
  tilt(rig, pose, B.neck, 0, breath * 1.6, 1)

  const turned = wrap(s.facing - p.facing)
  p.facing = s.facing
  p.lag.x = clamp(p.lag.x - turned * 0.35 * (1 - s.aim), -0.25, 0.25)
  const lag = follow(p.lag, 0, 0.12, dt)
  const sway = (Math.sin(t * 0.7) + Math.sin(t * 1.13 + 1) * 0.5) * 0.018 * (1 - s.aim) * calm
  for (const i of SPINE) twist(rig, pose, i, (lag + sway) / 3)

  const idle = (1 - s.aim) * (1 - s.free) * (1 - s.move * 0.7)
  const look = follow(p.look, glance(p.seed, t) * idle, 0.16, dt)
  const lead = follow(p.lead, clamp(s.ahead, -0.5, 0.5) * 0.6 * (1 - s.free), 0.06, dt)
  const yaw = look + lead - lag * 0.5
  twist(rig, pose, B.neck, yaw * 0.4)
  twist(rig, pose, B.head, yaw * 0.6)
  tilt(rig, pose, B.neck, -x, -z, 0.4)
}
