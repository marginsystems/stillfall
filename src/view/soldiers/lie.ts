import { Matrix4, Quaternion, Vector3 } from 'three'
import { cast, floorAt } from '../../sim/collide.ts'
import type { Field } from '../../sim/collide.ts'
import type { Pose } from './motion.ts'
import { turnBone } from './rig.ts'
import type { Rig } from './rig.ts'
import { ARMS, B, COUNT, UPPER_END } from './skeleton.ts'

const THICK = 0.045
const PALM = 0.035
const FINGERS = 0.17
const TIPS = 0.015
const MOST = 1.2
const from = new Vector3()
const way = new Vector3()
const tip = new Vector3()
const axis = new Vector3()
const turn = new Quaternion()
const UP = new Vector3(0, 1, 0)

function lift(rig: Rig, pose: Pose, root: number, floor: number): void {
  from.copy(rig.wp[root])
  const length = way.length()
  if (from.y + way.y >= floor || length < 1e-4) return
  const now = Math.asin(Math.min(1, Math.max(-1, way.y / length)))
  const want = Math.asin(Math.min(1, Math.max(-1, (floor - from.y) / length)))
  axis.crossVectors(way, UP)
  if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0)
  turnBone(rig, pose, root, turn.setFromAxisAngle(axis.normalize(), Math.min(MOST, Math.max(0, want - now))), UPPER_END)
}

export function armsOnFloor(rig: Rig, pose: Pose, under: (at: Vector3) => number = () => 0): void {
  const k = rig.scale
  const below = (): number => under(tip.addVectors(from, way))
  for (const { root, mid, end, side } of ARMS) {
    way.subVectors(rig.wp[mid], from.copy(rig.wp[root]))
    lift(rig, pose, root, THICK * k + below())
    way.subVectors(rig.wp[end], from.copy(rig.wp[mid]))
    lift(rig, pose, mid, PALM * k + below())
    way.set(side * FINGERS * k, 0, 0).applyQuaternion(rig.wq[end])
    from.copy(rig.wp[end])
    lift(rig, pose, end, TIPS * k + below())
  }
}

export type Ground = (x: number, z: number, y: number) => number

export interface Slope {
  ground: Ground
  x: number
  y: number
  z: number
}

const AROUND = 1.7
const FLAT = 0.03
const STEEP = 0.75
const STRIDE = 0.3
const head = new Vector3()
const feet = new Vector3()
const back = new Matrix4()

function floorNear({ ground, x, y, z }: Slope, toX: number, toZ: number): number {
  const steps = Math.ceil(Math.hypot(toX - x, toZ - z) / STRIDE)
  let under = y
  for (let i = 1; i <= steps; i++) under = ground(x + ((toX - x) * i) / steps, z + ((toZ - z) * i) / steps, under)
  return under
}

export function slopeAt(ground: Ground, { x, y, z }: Vector3): Slope | null {
  const s = { ground, x, y, z }
  for (const far of [AROUND / 2, AROUND])
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      if (Math.abs(floorNear(s, x + Math.sin(a) * far, z + Math.cos(a) * far) - y) > FLAT) return s
    }
  return null
}

export const heightAt = (s: Slope, at: Vector3): number => floorNear(s, at.x, at.z)

const SPREAD = 0.12
const SPOTS = [
  [0, 0],
  [SPREAD, 0],
  [-SPREAD, 0],
  [0, SPREAD],
  [0, -SPREAD],
] as const

const softHeightAt = (s: Slope, { x, z }: Vector3): number =>
  SPOTS.reduce((sum, [dx, dz]) => sum + floorNear(s, x + dx, z + dz), 0) / SPOTS.length

export function armFloor(s: Slope, at: Vector3, rest: number): number {
  const soft = softHeightAt(s, at)
  return soft + Math.max(0, heightAt(s, at) - soft) * rest
}

export function layAlong(rig: Rig, pose: Pose, s: Slope, world: Matrix4, share: number): void {
  if (share <= 0) return
  head.copy(rig.wp[B.head]).applyMatrix4(world)
  feet.copy(rig.wp[B.lFoot]).add(rig.wp[B.rFoot]).multiplyScalar(0.5).applyMatrix4(world)
  way.subVectors(head, feet)
  const long = Math.hypot(way.x, way.z)
  if (long < 0.3) return
  const rise = Math.max(-STEEP, Math.min(STEEP, Math.atan2(heightAt(s, head) - heightAt(s, feet), long)))
  way.y = 0
  axis.crossVectors(way, UP).normalize().transformDirection(back.copy(world).invert())
  turnBone(rig, pose, B.hips, turn.setFromAxisAngle(axis, rise * share), COUNT)
}

const EDGE = 0.5
const RAIL = 0.5
const EVEN = 0.1

export function roomAlong(
  floor: (x: number, z: number, y: number) => number,
  open: (from: Vector3, length: number) => number,
  at: Vector3,
  [dx, dz]: readonly [number, number],
  max: number,
): number {
  const feet = [at.clone()]
  let end = max
  let even = true
  for (let s = STRIDE; s < max; s += STRIDE) {
    const last = feet[feet.length - 1]
    const y = floor(at.x + dx * s, at.z + dz * s, last.y)
    const rail = floor(at.x + dx * s, at.z + dz * s, last.y + RAIL) > y + RAIL
    if (rail || y < last.y - EDGE) {
      end = s
      break
    }
    even &&= Math.abs(y - at.y) < EVEN
    feet.push(new Vector3(at.x + dx * s, y, at.z + dz * s))
  }
  if (even) return Math.min(end, open(at, end))
  for (const [i, from] of feet.entries()) {
    const length = Math.min(STRIDE, end - i * STRIDE)
    const free = open(from, length)
    if (free < length) return i * STRIDE + free
  }
  return end
}

const DEEPEST = 1.4
const UNDER = 0.03

export function floorUnder(field: Field, x: number, z: number, y: number): number {
  const under = floorAt(field, x, z, y, UNDER)
  return y - under > DEEPEST ? y : under
}

export const roomIn = (field: Field, at: Vector3, dx: number, dz: number, max: number): number =>
  roomAlong(
    (x, z, y) => floorAt(field, x, z, y),
    (from, length) => cast(field, [from.x, from.y + 0.5, from.z], [dx, 0, dz], length)?.t ?? length,
    at,
    [dx, dz],
    max,
  )
