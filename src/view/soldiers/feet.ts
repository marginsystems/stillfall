import { Matrix4, Vector3 } from 'three'
import { damp, smooth } from './ease.ts'
import type { Pose } from './motion.ts'
import { bendOf, solve, twoBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { LEGS } from './skeleton.ts'

interface Foot {
  anchor: Vector3
  offset: Vector3
  locked: boolean
}

export interface Feet {
  feet: [Foot, Foot]
  ball: [Vector3, Vector3]
}

const sole = (rig: Rig, k: number): Vector3 => new Vector3(0, -rig.rest[LEGS[k].end].y, rig.offset[LEGS[k].end + 1].z)

export const makeFeet = (rig: Rig): Feet => ({
  feet: [
    { anchor: new Vector3(), offset: new Vector3(), locked: false },
    { anchor: new Vector3(), offset: new Vector3(), locked: false },
  ],
  ball: [sole(rig, 0), sole(rig, 1)],
})

export function release(f: Feet): void {
  for (const foot of f.feet) {
    foot.locked = false
    foot.offset.set(0, 0, 0)
  }
}

export const ballOf = (rig: Rig, f: Feet, k: number, out: Vector3): Vector3 =>
  out.copy(f.ball[k]).applyQuaternion(rig.wq[LEGS[k].end]).add(rig.wp[LEGS[k].end])

const inv = new Matrix4()
const at = new Vector3()
const goal = new Vector3()
const pole = new Vector3()
const knee = new Vector3()
const target = new Vector3()

export function plantFeet(rig: Rig, pose: Pose, f: Feet, world: Matrix4, dt: number, weight: number): void {
  inv.copy(world).invert()
  const most = 0.1 * rig.scale
  for (let k = 0; k < 2; k++) {
    const foot = f.feet[k]
    ballOf(rig, f, k, at)
    const down = pose.down[k]
    if (!foot.locked && down > 0.7 && weight > 0.5) {
      foot.anchor.copy(at).add(foot.offset).applyMatrix4(world)
      foot.locked = true
    }
    if (foot.locked) {
      goal.copy(foot.anchor).applyMatrix4(inv).sub(at)
      goal.y = 0
      const d = goal.length()
      if (down < 0.4 || weight <= 0.5 || d > most * 1.6) foot.locked = false
      else {
        if (d > most) goal.multiplyScalar(most / d)
        foot.offset.lerp(goal, smooth(0.4, 0.8, down))
      }
    }
    if (!foot.locked) foot.offset.multiplyScalar(1 - damp(12, dt))
    const lift = Math.max(0, -at.y - 0.005)
    if (foot.offset.lengthSq() < 1e-8 && lift <= 0) continue
    target.copy(rig.wp[LEGS[k].end]).add(foot.offset)
    target.y += lift
    reachFoot(rig, pose, k, target)
  }
}

const kept = [new Vector3(), new Vector3()]

function reachFoot(rig: Rig, pose: Pose, k: number, to: Vector3): void {
  const limb = LEGS[k]
  bendOf(rig, limb, pole)
  knee.set(0, 0, 1).applyQuaternion(rig.wq[limb.root])
  pole.addScaledVector(knee, 0.03)
  twoBone(rig, pose, limb, to, pole, 0.004)
}

export function dip(rig: Rig, pose: Pose, amount: number): void {
  if (Math.abs(amount) < 1e-4) return
  for (let k = 0; k < 2; k++) kept[k].copy(rig.wp[LEGS[k].end])
  pose.hips.y -= amount
  solve(rig, pose)
  for (let k = 0; k < 2; k++) reachFoot(rig, pose, k, kept[k])
}
