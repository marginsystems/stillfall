import { Quaternion, Vector3 } from 'three'
import type { Part } from '../../sim/kinds.ts'
import { WEAPONS } from '../../sim/weapons.ts'
import { clamp, smooth, spring, wobble, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { addPose, clipOf, makePose, sample } from './motion.ts'
import type { Clip, Motion, Pose } from './motion.ts'
import { turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { ARMS, B, COUNT, SPINE, UPPER_END } from './skeleton.ts'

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

export const SPECIAL = {
  die_blast_back: 'die_blast',
  die_blast_left: 'die_blast',
  die_blast_right: 'die_blast',
  die_gut: 'die_front2',
  die_stab: 'die_back',
  die_leg_left: 'die_left',
  die_leg_right: 'die_right',
  die_crouch_back: 'die_crouch',
} as const satisfies Record<string, (typeof DEATHS)[number]>

export type DeathName = (typeof DEATHS)[number] | keyof typeof SPECIAL

const isSpecial = (name: DeathName): name is keyof typeof SPECIAL => name in SPECIAL

export const known = (m: Motion, name: DeathName): DeathName =>
  isSpecial(name) && !m.clips.has(name) ? SPECIAL[name] : name

const KNIFE = WEAPONS.knife.force

interface Fate {
  part: Part
  from: number
  force: number
  crouch: number
  running: boolean
  chance: number
}

export function chooseDeath(f: Fate): DeathName {
  const a = Math.abs(f.from)
  if (f.force >= 4.8) {
    if (a > Math.PI * 0.75) return 'die_blast_back'
    if (a > Math.PI * 0.3) return f.from > 0 ? 'die_blast_left' : 'die_blast_right'
    return 'die_blast'
  }
  if (f.crouch > 0.5) return a < Math.PI * 0.35 ? 'die_crouch_back' : 'die_crouch'
  if (f.running) return 'die_run'
  const front = a < Math.PI * 0.3
  const back = a > Math.PI * 0.7
  if (f.force >= 4 && front) return f.chance < 0.65 ? 'die_blast' : 'die_front'
  if (back && f.force === KNIFE) return 'die_stab'
  if (front && f.force > 2.8 && f.force < 4) return 'die_gut'
  if (f.part === 'leg') return f.chance < 0.5 ? 'die_leg_left' : 'die_leg_right'
  if (f.part === 'head') {
    if (front) return 'die_head'
    if (back) return 'die_head_back'
  }
  const knees = f.force < 2 ? 0.7 : 0.55
  if (front) return f.chance < knees ? 'die_front2' : 'die_front'
  if (back) return 'die_back'
  return f.from > 0 ? 'die_left' : 'die_right'
}

export const BLAST_TURN = 0.9

export function deathTurn(name: DeathName, fall: number, travel: number, heading: number): number {
  if (name.startsWith('die_blast')) return clamp(wrap(travel - fall), -BLAST_TURN, BLAST_TURN)
  if (name === 'die_run') return wrap(heading)
  return clamp(wrap(travel - fall), -0.4, 0.4) * (name === 'die_front2' ? 0 : 0.8)
}

export function variants(m: Motion, name: string): Clip[] {
  const out = [clipOf(m, name)]
  for (let i = 2; ; i++) {
    const c = m.clips.get(`${name}@${i}`)
    if (!c) return out
    out.push(c)
  }
}

function pick(m: Motion, name: string, chance: number): Clip {
  const all = variants(m, name)
  return all[Math.min(all.length - 1, Math.floor(chance * all.length))]
}

interface Impact {
  x: number
  z: number
  power: number
  part: Part
  side: number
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
  jolt: Spring
  shoveX: Spring
  shoveZ: Spring
  count: number
}

export const makeReaction = (): Reaction => ({
  flinches: [],
  pushX: spring(),
  pushZ: spring(),
  headX: spring(),
  headZ: spring(),
  twist: spring(),
  sink: spring(),
  jolt: spring(),
  shoveX: spring(),
  shoveZ: spring(),
  count: 0,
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
  const hard =
    (part === 'gut' || (part === 'chest' && strength >= 1.4)) && m.clips.has('hit_hard') && Math.abs(from) < Math.PI / 3
  r.count++
  const clip = pick(m, hard ? 'hit_hard' : hitClip(from), (r.count * 0.618) % 1)
  r.flinches.push({ clip, t: 0, w: clamp(0.4 + s * 0.4, 0, 1), mask: feel.mask })
  const px = feel.push < 0 ? 0 : dx
  const pz = feel.push < 0 ? -1 : dz
  const cap = (sp: Spring, add: number, most: number): void => {
    sp.v = clamp(sp.v + add, -most, most)
  }
  cap(r.pushX, px * feel.push * s * 2.2, 16)
  cap(r.pushZ, pz * feel.push * s * 2.2, 16)
  cap(r.headX, dx * Math.abs(feel.head) * s * 1.5, 22)
  cap(r.headZ, dz * Math.abs(feel.head) * s * 1.5, 22)
  cap(r.twist, side * feel.twist * s * 1.8, 16)
  cap(r.sink, feel.sink * s * 0.6, 2.5)
  cap(r.jolt, s * (part === 'arm' ? 40 : 28), 80)
  const shove = (part === 'leg' ? 0.5 : 1) * Math.min(s, 3) * 0.8
  cap(r.shoveX, dx * shove, 2.4)
  cap(r.shoveZ, dz * shove, 2.4)
}

const scratch = makePose()

export function addFlinches(r: Reaction, m: Motion, pose: Pose, dt: number): number {
  for (const f of r.flinches) {
    f.t += dt / f.clip.duration
    if (f.t < 1) addPose(pose, sample(m, f.clip, f.t, scratch), f.mask, f.w)
  }
  r.flinches = r.flinches.filter((f) => f.t < 1)
  wobble(r.pushX, 4, 0.5, dt)
  wobble(r.pushZ, 4, 0.5, dt)
  wobble(r.headX, 6, 0.42, dt)
  wobble(r.headZ, 6, 0.42, dt)
  wobble(r.twist, 3.6, 0.5, dt)
  wobble(r.jolt, 5, 0.5, dt)
  wobble(r.shoveX, 2.6, 0.75, dt)
  wobble(r.shoveZ, 2.6, 0.75, dt)
  return clamp(wobble(r.sink, 3, 0.65, dt), -0.02, 0.12)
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

export const joltOf = (r: Reaction): number => clamp(r.jolt.x, -0.5, 1.5)

export function shoveOf(r: Reaction, scale: number, out: Vector3): Vector3 {
  return out.set(clamp(r.shoveX.x, -0.06, 0.06) * scale, 0, clamp(r.shoveZ.x, -0.06, 0.06) * scale)
}

const pulse = (t: number, rise: number, fade: number): number =>
  t <= 0 ? 0 : t < rise ? 1 - (1 - t / rise) ** 2 : Math.exp(-(t - rise) / fade)

export function snap(rig: Rig, pose: Pose, hit: Impact, t: number): void {
  const k = pulse(t, 0.02, 0.14) * 0.22
  lean(rig, pose, B.neck, hit.x * k, hit.z * k, 0.35)
  lean(rig, pose, B.head, hit.x * k, hit.z * k, 0.65)
  turnBone(rig, pose, B.head, q.setFromAxisAngle(UP, hit.side * k * 0.35), UPPER_END)
}

export function impact(rig: Rig, pose: Pose, hit: Impact, t: number): void {
  if (t > 0.9 || hit.power <= 0) return
  const feel = FEEL[hit.part]
  const body = pulse(t, 0.06, 0.24) * hit.power
  const head = pulse(t, 0.04, 0.16) * hit.power
  const late = pulse(t - 0.04, 0.12, 0.22) * hit.power
  const fold = feel.push < 0
  const px = fold ? 0 : hit.x
  const pz = fold ? 1 : hit.z
  const trunk = body * clamp(Math.abs(feel.push) * 0.17, 0.25, 0.55)
  for (const i of SPINE) {
    lean(rig, pose, i, px * trunk, pz * trunk, 1 / 3)
    turnBone(rig, pose, i, q.setFromAxisAngle(UP, (hit.side * body * Math.min(0.4, feel.twist * 0.14)) / 3), UPPER_END)
  }
  const whip = hit.part === 'head' ? head * 0.5 : -late * 0.22
  lean(rig, pose, B.neck, hit.x * whip, hit.z * whip, 0.4)
  lean(rig, pose, B.head, hit.x * whip, hit.z * whip, 0.6)
  const fling = late * 0.35 * smooth(0, 0.2, t)
  for (const arm of ARMS) lean(rig, pose, arm.root, -hit.x * fling + arm.side * fling * 0.5, -hit.z * fling, 1)
}
