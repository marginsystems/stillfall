import { Quaternion, Vector3 } from 'three'
import type { Part } from '../../sim/kinds.ts'
import { clamp, spring, wobble, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { addPose, clipOf, makePose, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { B, COUNT, SPINE, UPPER_END } from './skeleton.ts'

export const DEATHS = [
  'die_front',
  'die_front2',
  'die_back',
  'die_left',
  'die_right',
  'die_head',
  'die_head_back',
  'die_crouch',
  'die_run',
  'die_blast',
] as const

export type DeathName = (typeof DEATHS)[number]

interface Fate {
  part: Part
  from: number
  force: number
  crouch: number
  running: boolean
  chance: number
}

export function chooseDeath(f: Fate): DeathName {
  if (f.force >= 4) return 'die_blast'
  if (f.crouch > 0.5) return 'die_crouch'
  if (f.running) return 'die_run'
  const a = Math.abs(f.from)
  const front = a < Math.PI * 0.3
  const back = a > Math.PI * 0.7
  if (f.part === 'head') {
    if (front) return 'die_head'
    if (back) return 'die_head_back'
  }
  if (front) return f.force < 2 && f.chance < 0.5 ? 'die_front2' : 'die_front'
  if (back) return 'die_back'
  return f.from > 0 ? 'die_left' : 'die_right'
}

export function deathTurn(name: DeathName, clip: Clip, travel: number, heading: number): number {
  if (name === 'die_blast') return wrap(travel - clip.fall)
  if (name === 'die_run') return wrap(heading)
  return clamp(wrap(travel - clip.fall), -0.5, 0.5) * (name === 'die_front2' ? 0 : 0.8)
}

interface Flinch {
  clip: Clip
  t: number
  w: number
  mask: Float32Array
}

export interface Reaction {
  flinches: Flinch[]
  pushX: Spring
  pushZ: Spring
  headX: Spring
  headZ: Spring
  twist: Spring
  sink: Spring
}

export const makeReaction = (): Reaction => ({
  flinches: [],
  pushX: spring(),
  pushZ: spring(),
  headX: spring(),
  headZ: spring(),
  twist: spring(),
  sink: spring(),
})

function mask(spine: number, head: number, arms: number): Float32Array {
  const m = new Float32Array(COUNT)
  for (const i of SPINE) m[i] = spine
  m[B.neck] = m[B.head] = head
  for (let i = B.lShoulder; i < UPPER_END; i++) m[i] = arms
  return m
}

interface Feel {
  mask: Float32Array
  push: number
  head: number
  twist: number
  sink: number
}

const FEEL: Record<Part, Feel> = {
  head: { mask: mask(0.5, 1, 0.4), push: 1.6, head: 9, twist: 1, sink: 0.2 },
  chest: { mask: mask(1, 0.7, 0.6), push: 3.2, head: 3, twist: 1.5, sink: 0.3 },
  gut: { mask: mask(0.9, 0.6, 0.5), push: -2.4, head: -2, twist: 0.8, sink: 0.9 },
  arm: { mask: mask(0.6, 0.4, 1), push: 1.4, head: 1, twist: 5, sink: 0.1 },
  leg: { mask: mask(0.5, 0.4, 0.3), push: -1.2, head: 1, twist: 1.2, sink: 1.6 },
  pack: { mask: mask(0.8, 0.6, 0.5), push: 2.6, head: 3, twist: 2, sink: 0.5 },
}

function hitClip(from: number): string {
  const a = Math.abs(from)
  if (a < Math.PI / 4) return 'hit_f'
  if (a > (Math.PI * 3) / 4) return 'hit_b'
  return from > 0 ? 'hit_l' : 'hit_r'
}

export function flinch(
  r: Reaction,
  m: Motion,
  part: Part,
  dx: number,
  dz: number,
  strength: number,
  side: number,
): void {
  const feel = FEEL[part]
  const s = clamp(strength, 0.3, 2.5) * 1.6
  const from = Math.atan2(-dx, -dz)
  if (r.flinches.length > 2) r.flinches.shift()
  r.flinches.push({ clip: clipOf(m, hitClip(from)), t: 0, w: clamp(0.4 + s * 0.4, 0, 1), mask: feel.mask })
  const px = feel.push < 0 ? 0 : dx
  const pz = feel.push < 0 ? -1 : dz
  r.pushX.v += px * feel.push * s
  r.pushZ.v += pz * feel.push * s
  r.headX.v += dx * Math.abs(feel.head) * s
  r.headZ.v += dz * Math.abs(feel.head) * s
  r.twist.v += side * feel.twist * s
  r.sink.v += feel.sink * s * 0.45
}

const scratch = makePose()

export function addFlinches(r: Reaction, m: Motion, pose: Pose, dt: number): number {
  for (const f of r.flinches) {
    f.t += dt / f.clip.duration
    if (f.t < 1) addPose(pose, sample(m, f.clip, f.t, scratch), f.mask, f.w)
  }
  if (r.flinches.length && r.flinches[0].t >= 1) r.flinches = r.flinches.filter((f) => f.t < 1)
  wobble(r.pushX, 3.2, 0.55, dt)
  wobble(r.pushZ, 3.2, 0.55, dt)
  wobble(r.headX, 4.5, 0.45, dt)
  wobble(r.headZ, 4.5, 0.45, dt)
  wobble(r.twist, 3, 0.55, dt)
  return clamp(wobble(r.sink, 2.6, 0.7, dt), -0.02, 0.12)
}

const q = new Quaternion()
const axis = new Vector3()
const UP = new Vector3(0, 1, 0)

function lean(rig: Rig, pose: Pose, bone: number, x: number, z: number, share: number): void {
  const a = Math.hypot(x, z)
  if (a < 1e-4) return
  axis.set(z / a, 0, -x / a)
  turnBone(rig, pose, bone, q.setFromAxisAngle(axis, Math.min(a, 0.6) * share), UPPER_END)
}

export function applyReaction(r: Reaction, rig: Rig, pose: Pose): void {
  for (const i of SPINE) {
    lean(rig, pose, i, r.pushX.x, r.pushZ.x, 1 / 3)
    if (Math.abs(r.twist.x) > 1e-4)
      turnBone(rig, pose, i, q.setFromAxisAngle(UP, clamp(r.twist.x, -0.5, 0.5) / 3), UPPER_END)
  }
  lean(rig, pose, B.neck, r.headX.x, r.headZ.x, 0.4)
  lean(rig, pose, B.head, r.headX.x, r.headZ.x, 0.6)
}
