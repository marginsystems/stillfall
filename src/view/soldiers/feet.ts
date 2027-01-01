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
  step: number
  from: Vector3
  lift: number
}

export interface Feet {
  feet: [Foot, Foot]
  ball: [Vector3, Vector3]
}

const sole = (rig: Rig, k: number): Vector3 => new Vector3(0, -rig.rest[LEGS[k].end].y, rig.offset[LEGS[k].end + 1].z)

const makeFoot = (): Foot => ({
  anchor: new Vector3(),
  offset: new Vector3(),
  locked: false,
  step: -1,
  from: new Vector3(),
  lift: 0,
})

export const makeFeet = (rig: Rig): Feet => ({
  feet: [makeFoot(), makeFoot()],
  ball: [sole(rig, 0), sole(rig, 1)],
})

export function release(f: Feet): void {
  for (const foot of f.feet) {
    foot.locked = false
    foot.step = -1
    foot.lift = 0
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
const STEP = 0.32

export function plantFeet(
  rig: Rig,
  pose: Pose,
  f: Feet,
  world: Matrix4,
  dt: number,
  weight: number,
  easing = false,
): void {
  inv.copy(world).invert()
  const most = (easing ? 0.12 : 0.12) * rig.scale
  for (let k = 0; k < 2; k++) {
    const foot = f.feet[k]
    const other = f.feet[1 - k]
    ballOf(rig, f, k, at)
    const down = pose.down[k]
    const low = at.y < 0.03 * rig.scale
    if (foot.step >= 0) {
      foot.step += dt / STEP
      const u = Math.min(1, foot.step)
      goal.copy(foot.from).applyMatrix4(inv).sub(at)
      goal.y = 0
      goal.clampLength(0, most)
      foot.offset.copy(goal).multiplyScalar(1 - smooth(0, 1, u))
      foot.lift = Math.sin(Math.PI * u) ** 2 * 0.05 * rig.scale
      if (u >= 1) {
        foot.step = -1
        foot.lift = 0
        foot.offset.set(0, 0, 0)
      }
    } else {
      const hold = easing ? low : down > 0.7
      if (!foot.locked && hold && weight > 0.5) {
        foot.anchor.copy(at).add(foot.offset).applyMatrix4(world)
        foot.locked = true
      }
      if (foot.locked) {
        goal.copy(foot.anchor).applyMatrix4(inv).sub(at)
        goal.y = 0
        const d = goal.length()
        if (weight <= 0.5 || (easing ? at.y > 0.05 * rig.scale : down < 0.4) || d > most * 2.2) foot.locked = false
        else if (!easing && d > 0.05 * rig.scale && other.step < 0) {
          foot.from.copy(foot.anchor)
          foot.step = 0
          foot.locked = false
        } else {
          if (d > most) goal.multiplyScalar(most / d)
          foot.offset.lerp(goal, easing ? damp(20, dt) : smooth(0.4, 0.8, down) * damp(40, dt))
        }
      }
      if (!foot.locked && foot.step < 0) foot.offset.multiplyScalar(1 - damp(8, dt))
    }
    const lift = Math.max(0, -at.y - 0.005) + foot.lift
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

export function shiftHips(rig: Rig, pose: Pose, by: Vector3): void {
  if (by.lengthSq() < 1e-10) return
  for (let k = 0; k < 2; k++) kept[k].copy(rig.wp[LEGS[k].end])
  pose.hips.add(by)
  solve(rig, pose)
  for (let k = 0; k < 2; k++) reachFoot(rig, pose, k, kept[k])
}
