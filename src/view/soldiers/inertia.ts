import { Quaternion, Vector3 } from 'three'
import { smooth } from './ease.ts'
import { copyPose, makePose } from './motion.ts'
import type { Pose } from './motion.ts'
import { COUNT } from './skeleton.ts'

export interface Inertia {
  last: Pose
  offset: Float32Array
  hips: Vector3
  gun: Vector3
  gunQ: Quaternion
  left: number
  primed: boolean
}

export const makeInertia = (): Inertia => ({
  last: makePose(),
  offset: makePose().q,
  hips: new Vector3(),
  gun: new Vector3(),
  gunQ: new Quaternion(),
  left: 0,
  primed: false,
})

const a = new Quaternion()
const b = new Quaternion()
const ID = new Quaternion()

export function carryOver(s: Inertia, next: Pose): void {
  if (!s.primed) return
  for (let i = 0; i < COUNT * 4; i += 4) {
    a.fromArray(next.q, i).invert()
    b.fromArray(s.last.q, i).premultiply(a).normalize().toArray(s.offset, i)
  }
  s.hips.subVectors(s.last.hips, next.hips)
  s.gun.subVectors(s.last.gun, next.gun)
  s.gunQ.copy(next.gunQ).invert().multiply(s.last.gunQ)
  s.left = 1
}

export function settle(s: Inertia, pose: Pose, dt: number, span = 0.28): void {
  if (s.left > 0) {
    s.left = Math.max(0, s.left - dt / span)
    const k = smooth(0, 1, s.left)
    for (let i = 0; i < COUNT * 4; i += 4) {
      b.slerpQuaternions(ID, a.fromArray(s.offset, i), k)
      a.fromArray(pose.q, i).multiply(b).normalize().toArray(pose.q, i)
    }
    pose.hips.addScaledVector(s.hips, k)
    pose.gun.addScaledVector(s.gun, k)
    pose.gunQ.multiply(b.slerpQuaternions(ID, s.gunQ, k))
  } else s.left = 0
  copyPose(s.last, pose)
  s.primed = true
}
