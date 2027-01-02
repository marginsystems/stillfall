import { Quaternion, Vector3 } from 'three'
import type { Pose } from './motion.ts'
import { B, COUNT, PARENT } from './skeleton.ts'
import type { Limb } from './skeleton.ts'

export interface Rig {
  offset: Vector3[]
  rest: Vector3[]
  wq: Quaternion[]
  wp: Vector3[]
  scale: number
}

const legLength = (r: readonly Vector3[]): number => r[14].distanceTo(r[15]) + r[15].distanceTo(r[16])

export function makeRig(rest: Vector3[], reference: readonly Vector3[]): Rig {
  return {
    rest,
    offset: rest.map((p, i) => (i ? p.clone().sub(rest[PARENT[i]]) : new Vector3())),
    wq: rest.map(() => new Quaternion()),
    wp: rest.map(() => new Vector3()),
    scale: legLength(rest) / legLength(reference),
  }
}

export function fitHips(pose: Pose, rig: Rig, reference: readonly Vector3[]): void {
  const s = rig.scale
  const sole = rig.rest[B.lFoot].y
  const ref = reference[B.lFoot].y
  if (Math.abs(s - 1) < 1e-3 && Math.abs(sole - ref) < 1e-3) return
  pose.hips.x *= s
  pose.hips.z *= s
  pose.hips.y = sole + (pose.hips.y - ref) * s
}

export function solve(rig: Rig, pose: Pose, from = 0, to = COUNT): void {
  for (let i = from; i < to; i++) {
    const p = PARENT[i]
    rig.wq[i].fromArray(pose.q, i * 4)
    if (p < 0) {
      rig.wp[i].copy(pose.hips)
      continue
    }
    rig.wq[i].premultiply(rig.wq[p])
    rig.wp[i].copy(rig.offset[i]).applyQuaternion(rig.wq[p]).add(rig.wp[p])
  }
}

const inv = new Quaternion()
const loc = new Quaternion()

export function setWorld(rig: Rig, pose: Pose, i: number, q: Quaternion): void {
  rig.wq[i].copy(q)
  const p = PARENT[i]
  if (p < 0) q.toArray(pose.q, 0)
  else
    loc
      .copy(inv.copy(rig.wq[p]).invert())
      .multiply(q)
      .toArray(pose.q, i * 4)
}

const turned = new Quaternion()

export function turnBone(rig: Rig, pose: Pose, i: number, by: Quaternion, to = COUNT): void {
  setWorld(rig, pose, i, turned.copy(rig.wq[i]).premultiply(by))
  solve(rig, pose, i + 1, to)
}

const dir = new Vector3()
const bend = new Vector3()
const mid = new Vector3()
const end = new Vector3()
const a = new Vector3()
const b = new Vector3()
const r1 = new Quaternion()
const r2 = new Quaternion()
const keep = new Quaternion()
const next = new Quaternion()

export function reach(rig: Rig, limb: Limb): number {
  return rig.offset[limb.mid].length() + rig.offset[limb.end].length()
}

export function twoBone(rig: Rig, pose: Pose, limb: Limb, target: Vector3, pole: Vector3, soft = 0.02): number {
  const root = rig.wp[limb.root]
  const l1 = rig.offset[limb.mid].length()
  const l2 = rig.offset[limb.end].length()
  dir.subVectors(target, root)
  const want = dir.length()
  dir.divideScalar(want || 1)
  const full = l1 + l2
  const start = full * (1 - soft)
  let d = Math.max(want, Math.abs(l1 - l2) + 0.01)
  if (d > start) {
    const span = full * soft
    d = start + span * 0.98 * (1 - Math.exp(-(d - start) / span))
  }
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  bend.copy(pole).addScaledVector(dir, -pole.dot(dir))
  if (bend.lengthSq() < 1e-10) bend.set(0, 0, 1).addScaledVector(dir, -dir.z)
  bend.normalize()
  mid.copy(root).addScaledVector(dir, x).addScaledVector(bend, h)
  end.copy(root).addScaledVector(dir, d)
  keep.copy(rig.wq[limb.end])
  a.subVectors(rig.wp[limb.mid], root).normalize()
  r1.setFromUnitVectors(a, b.subVectors(mid, root).normalize())
  a.subVectors(rig.wp[limb.end], rig.wp[limb.mid]).normalize().applyQuaternion(r1)
  r2.setFromUnitVectors(a, b.subVectors(end, mid).normalize()).multiply(r1)
  next.copy(rig.wq[limb.mid]).premultiply(r2)
  setWorld(rig, pose, limb.root, turned.copy(rig.wq[limb.root]).premultiply(r1))
  setWorld(rig, pose, limb.mid, next)
  setWorld(rig, pose, limb.end, keep)
  solve(rig, pose, limb.mid, Math.min(COUNT, limb.end + 2))
  return Math.max(0, want - d)
}

export function bendOf(rig: Rig, limb: Limb, out: Vector3): Vector3 {
  dir.subVectors(rig.wp[limb.end], rig.wp[limb.root]).normalize()
  out.subVectors(rig.wp[limb.mid], rig.wp[limb.root])
  return out.addScaledVector(dir, -out.dot(dir))
}

const twist = new Quaternion()
const axis = new Vector3()

export function shareTwist(rig: Rig, pose: Pose, limb: Limb, share: number): void {
  axis.copy(rig.offset[limb.end]).normalize()
  loc.fromArray(pose.q, limb.end * 4)
  const along = loc.x * axis.x + loc.y * axis.y + loc.z * axis.z
  let angle = 2 * Math.atan2(along, loc.w)
  if (angle > Math.PI) angle -= 2 * Math.PI
  if (angle < -Math.PI) angle += 2 * Math.PI
  keep.copy(rig.wq[limb.end])
  twist.setFromAxisAngle(axis, angle * share)
  setWorld(rig, pose, limb.mid, turned.copy(rig.wq[limb.mid]).multiply(twist))
  setWorld(rig, pose, limb.end, keep)
}
