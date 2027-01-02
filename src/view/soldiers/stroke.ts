import { Quaternion, Vector3 } from 'three'
import { along, place, seatOf, track } from '../gadgets/cuts.ts'
import { smooth } from './ease.ts'
import { reach, setWorld, shareTwist, twoBone } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Pose } from './motion.ts'
import type { Held } from './hold.ts'
import { ARMS } from './skeleton.ts'

const LEAN = 50
export const LANDS = 0.4
const LENGTH = 0.6

const ARC = track([
  { t: 0, at: [0.1, -0.2, -0.2], arm: [0, 0.4, -0.9], thumb: [0.1, 0.7, 0.6], lean: LEAN },
  { t: 0.26, at: [0.25, 0.17, 0.04], arm: [0.1, 0.9, 0.25], thumb: [0, -0.3, 1], lean: LEAN },
  { t: LANDS, at: [-0.14, -0.03, -0.54], arm: [-0.25, -0.05, -0.95], thumb: [0.55, 0.8, 0.1], lean: LEAN },
  { t: 0.5, at: [-0.42, -0.2, -0.38], arm: [-0.8, -0.3, -0.5], thumb: [0.5, 0.75, -0.4], lean: LEAN },
  { t: 0.66, at: [-0.46, -0.35, -0.2], arm: [-0.9, -0.42, -0.15], thumb: [0.4, 0.85, -0.3], lean: LEAN },
  { t: 1, at: [-0.16, -0.28, -0.3], arm: [-0.5, 0.05, -0.85], thumb: [0.2, 0.95, 0], lean: LEAN },
])

const TURNS = [
  [0, 0, 0],
  [0.26, -0.5, 0.06],
  [LANDS, 0.3, 0.3],
  [0.55, 0.55, 0.26],
  [0.7, 0.45, 0.12],
  [1, 0, 0],
] as const

export const SEAT: Quaternion = seatOf([-1, 0, 0], [0, 0, 1], LEAN)
const LOOSE = SEAT.clone().invert()
const OPEN = seatOf([0.5, 0.45, -0.75], [-0.1, 0.55, 0.8], 0).multiply(seatOf([1, 0, 0], [0, 0, 1], 0).invert())
const UP = new Vector3(0, 1, 0)
const SIDE = new Vector3(1, 0, 0)

export interface Stroke {
  at: number
  weight: number
  turn: number
  lean: number
}

export function strokeAt(swing: number, out: Stroke): Stroke {
  out.at = swing
  out.weight = swing < 0 ? 0 : smooth(0, 0.2, swing) * smooth(1, 0.72, swing)
  out.turn = out.lean = 0
  if (out.weight <= 0) return out
  const next = Math.max(
    1,
    TURNS.findIndex(([t]) => t >= swing),
  )
  const [a, b] = [TURNS[next - 1], TURNS[next]]
  const u = smooth(0, 1, (swing - a[0]) / (b[0] - a[0]))
  out.turn = a[1] + (b[1] - a[1]) * u
  out.lean = a[2] + (b[2] - a[2]) * u
  return out
}

const spot = place()
const face = new Quaternion()
const hand = new Quaternion()
const target = new Vector3()
const pole = new Vector3()

export function lower(held: Held, twist: number, scale: number, weight: number): void {
  face.setFromAxisAngle(UP, twist)
  held.pos.add(
    target
      .set(0.07, -0.13, -0.04)
      .multiplyScalar(scale * weight)
      .applyQuaternion(face),
  )
  pole.copy(SIDE).applyQuaternion(face)
  held.q.premultiply(hand.setFromAxisAngle(pole, 0.7 * weight))
}

export function stroke(rig: Rig, pose: Pose, s: Stroke, twist: number): void {
  const limb = ARMS[1]
  along(ARC, s.at, spot)
  face.setFromAxisAngle(UP, twist + Math.PI)
  target
    .copy(spot.at)
    .multiplyScalar(reach(rig, limb) / LENGTH)
    .applyQuaternion(face)
    .add(rig.wp[limb.root])
  target.lerp(rig.wp[limb.end], 1 - s.weight)
  hand.copy(face).multiply(spot.turn).multiply(LOOSE)
  hand.slerp(rig.wq[limb.end], 1 - s.weight)
  pole.set(0.7, -0.6, 0.25).applyQuaternion(face)
  twoBone(rig, pose, limb, target, pole, 0.03)
  setWorld(rig, pose, limb.end, hand)
  shareTwist(rig, pose, limb, 0.5)
}

export function guard(rig: Rig, pose: Pose, weight: number, twist: number): void {
  const limb = ARMS[0]
  face.setFromAxisAngle(UP, twist + Math.PI)
  target
    .set(0.13, -0.2, -0.3)
    .multiplyScalar(reach(rig, limb) / LENGTH)
    .applyQuaternion(face)
    .add(rig.wp[limb.root])
  target.lerp(rig.wp[limb.end], 1 - weight)
  hand.copy(face).multiply(OPEN)
  hand.slerp(rig.wq[limb.end], 1 - weight)
  pole.set(-0.7, -0.6, 0.25).applyQuaternion(face)
  twoBone(rig, pose, limb, target, pole, 0.03)
  setWorld(rig, pose, limb.end, hand)
  shareTwist(rig, pose, limb, 0.5)
}
