import { Matrix4, Quaternion, Vector3 } from 'three'
import { reachFoot } from './feet.ts'
import { clamp, follow, spring } from './ease.ts'
import type { Spring } from './ease.ts'
import type { Pose } from './motion.ts'
import { setWorld, solve, turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { B, BONES, LEGS, SPINE, UPPER_END } from './skeleton.ts'
import type { Limb } from './skeleton.ts'

export interface Skid extends Spring {
  clock: number
}

const HALF = 0.05
const HIPS = { y: 0.15, z: -0.12, back: 0.5, roll: -0.16, turn: -0.22 } as const
const CHEST = 0.86
const EASE = 0.45
const RATTLE = { hips: 0.006, lean: 0.016, rate: 47 } as const
const ANKLE = 0.085
const TOE = 0.03

interface Leg {
  at: Vector3
  pole: Vector3
  foot: Quaternion
}

const facing = (toes: Vector3, up: Vector3): Quaternion => {
  const z = toes.normalize()
  const x = new Vector3().crossVectors(up, z).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z))
}

const AHEAD: Leg = {
  at: new Vector3(0.1, 0.115, 0.74),
  pole: new Vector3(0.12, 1, 0.1),
  foot: facing(new Vector3(0.22, 0.86, 0.5), new Vector3(0, 0.5, -0.86)),
}
const UNDER: Leg = {
  at: new Vector3(0.04, 0.085, 0.3),
  pole: new Vector3(-1, 0.12, 0.5),
  foot: facing(new Vector3(0.75, -0.05, 0.65), new Vector3(-0.65, 0.1, 0.75)),
}
const FORM: readonly [Leg, Leg] = [AHEAD, UNDER]

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const q = new Quaternion()
const lean = new Quaternion()
const part = new Quaternion()
const goal = new Vector3()
const turns = BONES.map(() => new Quaternion())
const thigh = new Quaternion()
const shin = new Quaternion()
const dir = new Vector3()
const bend = new Vector3()
const knee = new Vector3()
const side = new Vector3()
const basis = new Matrix4()

function along(bone: Vector3, front: Vector3, out: Quaternion): Quaternion {
  const y = bone.normalize().negate()
  const z = bend.copy(front).addScaledVector(y, -front.dot(y)).normalize()
  return out.setFromRotationMatrix(basis.makeBasis(side.crossVectors(y, z), y, z))
}

function bendLeg(rig: Rig, limb: Limb, ankle: Vector3, pole: Vector3): void {
  const root = rig.wp[limb.root]
  const l1 = rig.offset[limb.mid].length()
  const l2 = rig.offset[limb.end].length()
  dir.subVectors(ankle, root)
  const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.985)
  dir.normalize()
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  bend.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize()
  knee
    .copy(dir)
    .multiplyScalar(x)
    .addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - x * x)))
  const front = bend.clone()
  along(knee.clone(), front, thigh).multiply(untilt(rig.offset[limb.mid]))
  along(dir.multiplyScalar(d).sub(knee), front, shin).multiply(untilt(rig.offset[limb.end]))
}

const untilt = (offset: Vector3): Quaternion => along(offset.clone(), Z, part).invert()

export const makeSkid = (): Skid => ({ ...spring(), clock: 0 })

export function easeSkid(s: Skid, low: number, dt: number): number {
  follow(s, low, HALF, dt)
  s.clock += dt
  if (low === 0 && s.x < 0.002) s.x = s.v = 0
  return clamp(s.x, 0, 1)
}

export function skidPose(rig: Rig, pose: Pose, weight: number, pace: number, clock: number): void {
  const w = clamp(weight, 0, 1)
  const fast = clamp(pace, 0, 1)
  const shake = Math.sin(clock * RATTLE.rate) * 0.6 + Math.sin(clock * RATTLE.rate * 1.63 + 1) * 0.4
  const back = HIPS.back * (1 - EASE * 0.5 * (1 - fast)) + shake * RATTLE.lean * fast
  const s = rig.scale
  for (const { root, mid, end } of LEGS) for (const bone of [root, mid, end]) turns[bone].copy(rig.wq[bone])
  pose.hips.x *= 1 - w
  pose.hips.y += (HIPS.y * s + (shake + 1) * RATTLE.hips * fast * s - pose.hips.y) * w
  pose.hips.z += (HIPS.z * s - pose.hips.z) * w
  lean
    .setFromAxisAngle(Y, HIPS.turn * w)
    .multiply(q.setFromAxisAngle(X, -back * w))
    .multiply(q.setFromAxisAngle(Z, HIPS.roll * w))
  solve(rig, pose)
  dir.subVectors(rig.wp[B.neck], rig.wp[B.hips])
  const stoop = clamp(Math.atan2(dir.z, dir.y), -0.2, 0.7)
  const chest = CHEST * (1 - EASE * (1 - fast)) + stoop + shake * RATTLE.lean * fast
  turnBone(rig, pose, B.hips, lean)
  const up = ((back - chest) * w) / SPINE.length
  for (const i of SPINE) {
    q.setFromAxisAngle(X, up).multiply(part.setFromAxisAngle(Y, (-HIPS.turn * w) / SPINE.length))
    q.multiply(part.setFromAxisAngle(Z, (-HIPS.roll * w) / SPINE.length))
    turnBone(rig, pose, i, q, UPPER_END)
  }
  q.setFromAxisAngle(X, (chest * w) / 2)
  turnBone(rig, pose, B.neck, q, UPPER_END)
  turnBone(rig, pose, B.head, q, UPPER_END)
  LEGS.forEach((limb, k) => {
    const { at, pole, foot } = FORM[k]
    bendLeg(rig, limb, goal.copy(at).multiplyScalar(s), pole)
    for (const [bone, to] of [
      [limb.root, thigh],
      [limb.mid, shin],
      [limb.end, foot],
    ] as const) {
      setWorld(rig, pose, bone, q.slerpQuaternions(turns[bone], to, w))
      solve(rig, pose, bone + 1, limb.end + 2)
    }
    const deep = Math.max(ANKLE * s - rig.wp[limb.end].y, TOE * s - rig.wp[limb.end + 1].y)
    if (deep > 0) reachFoot(rig, pose, k, goal.copy(rig.wp[limb.end]).setY(rig.wp[limb.end].y + deep))
  })
}
