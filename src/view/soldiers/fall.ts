import { Quaternion, Vector3 } from 'three'
import type { Part } from '../../sim/kinds.ts'
import { clamp, lerp, smooth, wrap } from './ease.ts'
import { makePose, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { bendOf, turnBone, twoBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { ARMS, B, COUNT, LEGS, SPINE, UPPER_END } from './skeleton.ts'

export type Cause = 'shot' | 'saw' | 'tool' | 'blast'

export function causeOf(force: number): Cause {
  if (force >= 4.8) return 'blast'
  if (force >= 4) return 'tool'
  return force > 2.8 ? 'saw' : 'shot'
}

export const LOCK: Record<Cause, number> = { shot: 0.15, saw: 0.16, tool: 0.1, blast: 0.06 }

const UP = new Vector3(0, 1, 0)
const q = new Quaternion()
const axis = new Vector3()
const v = new Vector3()
const pole = new Vector3()
const probe = makePose()

const part = new Quaternion()

function heading(pose: Pose): number {
  const hips = v.set(0, 0, 1).applyQuaternion(q.fromArray(pose.q, 0))
  const low = Math.atan2(hips.x, hips.z)
  for (const i of SPINE) q.multiply(part.fromArray(pose.q, i * 4))
  const chest = v.set(0, 0, 1).applyQuaternion(q)
  return low + wrap(Math.atan2(chest.x, chest.z) - low) * 0.5
}

const gives = new WeakMap<Clip, number>()

export function giveOf(m: Motion, c: Clip): number {
  const known = gives.get(c)
  if (known !== undefined) return known
  const frames = Math.round(c.duration * 30)
  const high = 0.83 * (m.rest[B.hips]?.y ?? 0.94)
  let at = 0
  for (let i = 0; i <= frames; i++) if (sample(m, c, i / frames, probe).hips.y > high) at = i / 30
  gives.set(c, at)
  return at
}

export interface Entry {
  clip: Clip
  mirror: boolean
  start: number
  x: number
  z: number
  yaw: number
  fall: number
}

function flip(p: Pose): void {
  for (let i = 0; i < COUNT; i++) {
    p.q[i * 4 + 1] *= -1
    p.q[i * 4 + 2] *= -1
  }
  const swap = (a: number, b: number): void => {
    for (let k = 0; k < 4; k++) {
      const t = p.q[a * 4 + k]
      p.q[a * 4 + k] = p.q[b * 4 + k]
      p.q[b * 4 + k] = t
    }
  }
  for (let i = 0; i < 4; i++) {
    swap(B.lShoulder + i, B.rShoulder + i)
    swap(B.lThigh + i, B.rThigh + i)
  }
  p.hips.x *= -1
}

function raw(m: Motion, e: Entry, t: number, out: Pose): Pose {
  sample(m, e.clip, Math.min(1, t / e.clip.duration), out)
  if (e.mirror) flip(out)
  return out
}

export function enter(m: Motion, clip: Clip, mirror: boolean, start: number, from: Pose): Entry {
  const e: Entry = { clip, mirror, start, x: 0, z: 0, yaw: 0, fall: 0 }
  raw(m, e, clip.duration, probe)
  const ex = probe.hips.x
  const ez = probe.hips.z
  raw(m, e, start, probe)
  e.x = probe.hips.x
  e.z = probe.hips.z
  e.yaw = wrap(heading(from) - heading(probe))
  const own = Math.hypot(ex - e.x, ez - e.z) > 0.2 ? Math.atan2(ex - e.x, ez - e.z) : mirror ? -clip.fall : clip.fall
  e.fall = wrap(own + e.yaw)
  return e
}

export function follow(m: Motion, e: Entry, t: number, out: Pose): Pose {
  raw(m, e, t, out)
  out.hips.x -= e.x
  out.hips.z -= e.z
  q.setFromAxisAngle(UP, e.yaw)
  out.hips.applyQuaternion(q)
  q.multiply(new Quaternion().fromArray(out.q, 0)).toArray(out.q, 0)
  return out
}

export interface Blow {
  x: number
  z: number
  power: number
  part: Part
  side: number
  cause: Cause
}

function lean(rig: Rig, pose: Pose, bone: number, x: number, z: number, angle: number): void {
  const l = Math.hypot(x, z)
  if (l < 1e-4 || Math.abs(angle) < 1e-4) return
  axis.set(z / l, 0, -x / l)
  turnBone(rig, pose, bone, q.setFromAxisAngle(axis, angle), UPPER_END)
}

const TRUNK: Record<Part, number> = { head: 0.1, chest: 0.3, gut: -0.34, arm: 0.16, leg: -0.14, pack: 0.24 }
const HEAD: Record<Part, number> = { head: 0.5, chest: -0.2, gut: -0.12, arm: -0.06, leg: 0.05, pack: -0.22 }
const TWIST: Record<Part, number> = { head: 0.08, chest: 0.16, gut: 0.1, arm: 0.42, leg: 0.1, pack: 0.2 }

export function caught(rig: Rig, pose: Pose, b: Blow, clock: number, lock: number, age: number): void {
  const fade = age > 0 ? Math.exp(-((age / 0.17) ** 2)) : 1
  if (fade < 0.01) return
  const rise = 1 - (1 - clamp(clock / 0.05, 0, 1)) ** 3
  const held = clock > 0.05 && clock < lock ? Math.exp(-(clock - 0.05) / 0.06) : 0
  const shiver = held * 0.012 * Math.sin(clock * 210)
  const k = rise * fade * b.power
  const trunk = TRUNK[b.part] * k * (b.cause === 'tool' ? 1.35 : 1)
  const ahead = TRUNK[b.part] < 0
  const x = ahead ? 0 : b.x
  const z = ahead ? -1 : b.z
  for (const i of SPINE) {
    lean(rig, pose, i, x, z, trunk / 3 + shiver)
    turnBone(rig, pose, i, q.setFromAxisAngle(UP, (b.side * TWIST[b.part] * k) / 3), UPPER_END)
  }
  const whip = (b.cause === 'tool' ? 0.62 : HEAD[b.part]) * k
  lean(rig, pose, B.neck, b.x, b.z, whip * 0.4)
  lean(rig, pose, B.head, b.x, b.z, whip * 0.6 + shiver * 1.5)
  for (const arm of ARMS) {
    lean(rig, pose, arm.root, -b.x, -b.z, 0.14 * k)
    lean(rig, pose, arm.root, arm.side, 0, 0.1 * k)
  }
}

export function fold(rig: Rig, pose: Pose, b: Blow, clock: number, age: number): void {
  const k = smooth(0.02, 0.2, clock) * (1 - 0.8 * smooth(0.35, 1, age)) * b.power
  if (k < 0.01) return
  for (const i of SPINE) {
    lean(rig, pose, i, 0, 1, 0.24 * k)
    lean(rig, pose, i, b.side, 0, 0.07 * k)
  }
  lean(rig, pose, B.neck, 0, 1, 0.16 * k)
  lean(rig, pose, B.head, 0, 1, 0.2 * k)
  for (const arm of ARMS) {
    lean(rig, pose, arm.root, -arm.side, 0.6, 0.3 * k)
    lean(rig, pose, arm.mid, -arm.side, 0.2, 0.45 * k)
  }
}

export function settle(rig: Rig, pose: Pose, side: number, since: number): number {
  if (since <= 0 || since > 2.5) return 0
  const roll = side * 0.2 * smooth(0.05, 0.9, since)
  const shock = Math.exp(-since * 6.5) * Math.sin(since * 22)
  for (const i of SPINE) turnBone(rig, pose, i, q.setFromAxisAngle(axis.set(1, 0, 0), shock * 0.022), UPPER_END)
  turnBone(rig, pose, B.head, q.setFromAxisAngle(axis.set(0, 0, 1), roll + shock * 0.09), UPPER_END)
  for (const arm of ARMS)
    turnBone(rig, pose, arm.mid, q.setFromAxisAngle(axis.set(0, 0, 1), arm.side * shock * 0.1), UPPER_END)
  return since < 0.16 ? 0.02 * Math.sin((since / 0.16) * Math.PI) : 0
}

export function buckle(rig: Rig, pose: Pose, at: readonly Vector3[], turn: number, age: number): void {
  const k = 1 - smooth(0.04, 0.46, age)
  if (k <= 0) return
  for (let i = 0; i < 2; i++) {
    const limb = LEGS[i]
    v.copy(at[i]).applyAxisAngle(UP, -turn)
    v.lerp(rig.wp[limb.end], 1 - k)
    bendOf(rig, limb, pole)
    axis.set(0, 0, 1).applyQuaternion(rig.wq[limb.root])
    twoBone(rig, pose, limb, v, pole.addScaledVector(axis, 0.05), 0.004)
  }
}

export interface Toss {
  reach: number
  height: number
  time: number
}

export const TOSS: Record<Cause, Toss> = {
  shot: { reach: 0, height: 0, time: 0.5 },
  saw: { reach: 0.28, height: 0, time: 0.42 },
  tool: { reach: 0.85, height: 0.15, time: 0.48 },
  blast: { reach: 1.9, height: 0.26, time: 0.6 },
}

export function glide(t: Toss, age: number): number {
  const u = clamp(age / (t.time * 1.5), 0, 1)
  return t.reach * (1 - (1 - u) ** 2.2)
}

export function hop(t: Toss, age: number): number {
  const u = clamp(age / t.time, 0, 1)
  return t.height * 4 * u * (1 - u)
}

export const gather = (age: number): number => lerp(0.62, 1.16, smooth(0, 0.42, age))
