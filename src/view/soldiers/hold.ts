import { Matrix4, Quaternion, Vector3 } from 'three'
import type { WeaponId } from '../../sim/kinds.ts'
import { clamp, lerp, smooth } from './ease.ts'
import type { Motion, Pose } from './motion.ts'
import { bendOf, reach, setWorld, shareTwist, twoBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { ARMS, B } from './skeleton.ts'

export interface GunSpec {
  id: WeaponId
  muzzle: Vector3
  sight: Vector3
  fore: Vector3
  mag: Vector3
  lo: Vector3
  hi: Vector3
  kick: number
  climb: number
  size: number
}

export interface Hands {
  palm: [Vector3, Vector3]
  left: Quaternion
  right: Quaternion
  fore: Vector3
  seat: Vector3
  fingers: Quaternion[]
}

export interface Held {
  pos: Vector3
  q: Quaternion
  miss: [number, number]
}

const KICK: Record<WeaponId, [number, number]> = {
  carbine: [0.035, 0.07],
  repeater: [0.028, 0.055],
  sniper: [0.07, 0.16],
  pistol: [0.03, 0.28],
  heavy: [0.025, 0.035],
}

const fromGun = (v: readonly number[]): Vector3 => new Vector3(-v[0], v[1], -v[2])

export function gunSpec(id: WeaponId, e: Record<string, number[]>, size = 1): GunSpec {
  const lo = fromGun(e.lo).multiplyScalar(size)
  const hi = fromGun(e.hi).multiplyScalar(size)
  const at = (k: string): Vector3 => fromGun(e[k]).multiplyScalar(size)
  return {
    id,
    muzzle: at('muzzle'),
    sight: at('sight'),
    fore: at('fore'),
    mag: at('mag'),
    lo: lo.clone().min(hi),
    hi: hi.clone().max(lo),
    kick: KICK[id][0],
    climb: KICK[id][1],
    size,
  }
}

const basis = new Matrix4()

function frame(f: Vector3, p: Vector3): Matrix4 {
  const x = f.clone().normalize()
  const y = p.clone().addScaledVector(x, -p.dot(x)).normalize()
  return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y))
}

function handFrame(side: number, fingers: Vector3, palm: Vector3): Quaternion {
  const rest = frame(new Vector3(side, 0, 0), new Vector3(0, -1, 0)).transpose()
  return new Quaternion().setFromRotationMatrix(basis.multiplyMatrices(frame(fingers, palm), rest))
}

const THUMB = new Vector3(0.75, -0.35, 0.56).normalize()

const CURL = new Vector3(0, 0, -1)

export function makeHands(m: Motion, id: WeaponId, palmL: Vector3, palmR: Vector3): Hands {
  const fingers = m.grip.slice()
  let left = m.holdL.clone()
  const seat = new Vector3()
  if (id === 'pistol') {
    seat.set(0, -0.04, -0.015)
    left = handFrame(1, new Vector3(-0.4, 0.15, 0.9), new Vector3(-0.95, 0.25, -0.2))
    const along = new Vector3(-0.15, 0.15, 1).normalize().applyQuaternion(left.clone().invert())
    fingers[0] = new Quaternion().setFromUnitVectors(THUMB, along)
    for (let f = 0; f < 4; f++)
      [0.6, 0.9, 0.5].forEach(
        (a, k) => (fingers[3 + f * 3 + k] = new Quaternion().setFromAxisAngle(CURL, a + f * 0.05)),
      )
  }
  return { palm: [palmL, palmR], left, right: m.holdR.clone(), fore: m.fore.clone(), seat, fingers }
}

const v = new Vector3()
const w = new Vector3()
const fwd = new Vector3()
const aimQ = new Quaternion()
const fix = new Quaternion()
const ID = new Quaternion()
const UP = new Vector3(0, 1, 0)
const look = new Matrix4()
const ZERO = new Vector3()

function lookAlong(dir: Vector3, out: Quaternion): Quaternion {
  look.lookAt(dir, ZERO, UP)
  return out.setFromRotationMatrix(look)
}

export interface Carry {
  aim: number
  dir: Vector3
  free: number
  kick: number
}

export function place(rig: Rig, pose: Pose, spec: GunSpec, hands: Hands, c: Carry, out: Held): void {
  const chest = rig.wq[B.chest]
  out.pos.copy(pose.gun).multiplyScalar(rig.scale).applyQuaternion(chest).add(rig.wp[B.chest])
  out.q.copy(chest).multiply(pose.gunQ)
  const lock = smooth(0.3, 1, c.aim) * (1 - c.free)
  if (spec.id === 'pistol') {
    v.addVectors(rig.wp[B.lArm], rig.wp[B.rArm]).multiplyScalar(0.5)
    const arm = reach(rig, ARMS[1])
    fwd.set(c.dir.x, lerp(-0.55, c.dir.y, c.aim), c.dir.z).normalize()
    w.copy(v).addScaledVector(fwd, arm * lerp(0.62, 0.9, c.aim))
    w.y -= lerp(0.14, 0.02, c.aim) * rig.scale
    out.pos.lerp(w, 1 - c.free * 0.5)
    out.q.slerp(lookAlong(fwd, aimQ), 1 - c.free * 0.7)
  } else {
    const shift = (hands.fore.z * rig.scale - spec.fore.z) * 0.45
    out.pos.addScaledVector(fwd.set(0, 0, 1).applyQuaternion(out.q), shift)
    if (spec.id === 'heavy') out.pos.y -= 0.1 * rig.scale * (1 - c.aim * 0.4)
    if (rig.scale > 1.1) out.pos.addScaledVector(fwd, (rig.scale - 1) * 0.5)
    if (lock > 0) {
      fwd.set(0, 0, 1).applyQuaternion(out.q)
      fix.setFromUnitVectors(fwd, c.dir)
      out.q.premultiply(aimQ.copy(ID).slerp(fix, lock))
    }
  }
  if (c.kick !== 0) {
    fwd.set(0, 0, 1).applyQuaternion(out.q)
    out.pos.addScaledVector(fwd, -spec.kick * c.kick)
    out.q.multiply(fix.setFromAxisAngle(v.set(1, 0, 0), -spec.climb * c.kick))
  }
}

const AWAY = 0.09
const SAG = { out: 0.7, ahead: -0.2, pull: 0.5 }
const target = new Vector3()
const pole = new Vector3()
const hq = new Quaternion()
const wrist = new Vector3()

function wristFor(spec: GunSpec, hands: Hands, held: Held, k: number, out: Vector3): Vector3 {
  hq.copy(held.q).multiply(k ? hands.right : hands.left)
  if (k) out.copy(hands.seat)
  else if (spec.id === 'pistol') out.set(0.022, -0.055, -0.005)
  else out.copy(spec.fore)
  if (!k && spec.id === 'heavy') out.y += 0.026 * spec.size
  out.applyQuaternion(held.q)
  return out.add(held.pos).sub(v.copy(hands.palm[k]).applyQuaternion(hq))
}

export function level(rig: Rig, held: Held, weight: number): void {
  const shoulder = rig.wp[B.rArm]
  fwd.set(0, 1, 0).applyQuaternion(rig.wq[B.chest])
  const lean = Math.max(0, Math.atan2(-fwd.z, fwd.y))
  held.pos.sub(shoulder).applyAxisAngle(v.set(1, 0, 0), lean * weight)
  held.pos.add(shoulder).addScaledVector(v.set(0, 0, 1).applyQuaternion(held.q), AWAY * weight)
}

export function keepInReach(rig: Rig, spec: GunSpec, hands: Hands, held: Held, left: number): void {
  for (let pass = 0; pass < 2; pass++)
    for (let k = 0; k < 2; k++) {
      const weight = k ? 1 : left
      if (weight <= 0) continue
      const limb = ARMS[k]
      wristFor(spec, hands, held, k, wrist)
      w.subVectors(wrist, rig.wp[limb.root])
      const d = w.length()
      const most = reach(rig, limb) * 0.96
      if (d > most) held.pos.addScaledVector(w, (-(d - most) / d) * weight)
    }
}

export function grip(
  rig: Rig,
  pose: Pose,
  spec: GunSpec,
  hands: Hands,
  held: Held,
  weight: number,
  left: number,
  sag = 0,
): void {
  held.miss[0] = held.miss[1] = 0
  if (weight <= 0) return
  for (let k = 1; k >= 0; k--) {
    const wt = k ? weight : weight * left
    if (wt <= 0) continue
    const limb = ARMS[k]
    wristFor(spec, hands, held, k, wrist)
    target.copy(rig.wp[limb.end]).lerp(wrist, wt)
    bendOf(rig, limb, pole)
    w.set(limb.side * 0.5, -1, -0.1).applyQuaternion(rig.wq[B.chest])
    pole.addScaledVector(w, 0.04)
    if (sag > 0) pole.addScaledVector(w.set(limb.side * SAG.out, -1, SAG.ahead), SAG.pull * sag)
    if (spec.id === 'pistol')
      pole.lerp(
        w
          .set(limb.side * 0.6, -1, 0)
          .applyQuaternion(held.q)
          .multiplyScalar(0.2),
        wt,
      )
    hq.slerp(rig.wq[limb.end], 1 - wt)
    const miss = twoBone(rig, pose, limb, target, pole, 0.03)
    setWorld(rig, pose, limb.end, hq)
    shareTwist(rig, pose, limb, 0.5 * wt)
    held.miss[k] = miss
  }
}

export const kickCurve = (t: number): number => (t < 0 ? 0 : t < 0.03 ? t / 0.03 : Math.exp(-(t - 0.03) * 16))

export const clampPitch = (p: number): number => clamp(p, -1.1, 1.1)
