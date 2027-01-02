import { Quaternion, Vector3 } from 'three'
import type { Object3D, PerspectiveCamera } from 'three'
import type { Arm } from '../../src/view/arms/hand/arm.ts'

const DEGREES = 180 / Math.PI

export interface Bend {
  back: number
  thumbward: number
  turned: number
  slope: number
}

type Limits = Readonly<Partial<Record<keyof Bend, readonly [number, number]>>>

export const SUPPORTING: Limits = {
  back: [-15, 40],
  thumbward: [-30, 25],
  turned: [60, 160],
  slope: [40, 110],
}

export const TRIGGER: Limits = {
  back: [-26, 32],
  thumbward: [-30, 25],
  turned: [15, 95],
  slope: [115, 150],
}

export const UPRIGHT: Limits = {
  back: TRIGGER.back,
  thumbward: TRIGGER.thumbward,
  turned: TRIGGER.turned,
  slope: SUPPORTING.slope,
}

export const THROWING: Limits = {
  back: [-25, 10],
  thumbward: [-12, 12],
}

export const CUTTING: Limits = {
  back: [-25, 25],
  thumbward: [-30, 12],
}

const at = (o: Object3D): Vector3 => o.getWorldPosition(new Vector3())

function bone(arm: Arm, name: string): Object3D {
  const b = arm.bones.get(name)
  if (!b) throw Error(`the ${arm.side} arm has no ${name}`)
  return b
}

export function bendOf(arm: Arm, camera: PerspectiveCamera): Bend {
  const hand = bone(arm, 'hand')
  const root = hand.parent
  if (!root) throw Error(`the ${arm.side} hand hangs in the air`)
  camera.updateMatrixWorld()
  const wrist = at(hand),
    elbow = root.localToWorld(arm.elbow.clone()),
    shoulder = root.localToWorld(arm.shoulder.clone()),
    facing = hand.getWorldQuaternion(new Quaternion()),
    inHand = facing.clone().invert()

  const forearm = wrist.clone().sub(elbow).normalize(),
    upper = elbow.clone().sub(shoulder).normalize(),
    palm = new Vector3(0, 0, -1).applyQuaternion(facing)
  const local = forearm.clone().negate().applyQuaternion(inHand),
    thumb = Math.sign(at(bone(arm, 'thumb1')).sub(wrist).applyQuaternion(inHand).x)

  const inward = upper.clone().cross(forearm).normalize()
  if (arm.side === 'right') inward.negate()
  const up = upper.clone().negate()
  up.addScaledVector(forearm, -up.dot(forearm)).normalize()
  const turned = Math.atan2(palm.dot(up), palm.dot(inward)) * DEGREES

  const near = wrist.clone().addScaledVector(forearm, -0.12).project(camera),
    far = wrist.clone().project(camera)
  return {
    back: Math.atan2(local.z, -local.y) * DEGREES,
    thumbward: Math.atan2(local.x * thumb, -local.y) * DEGREES,
    turned: turned < -90 ? turned + 360 : turned,
    slope: Math.atan2(far.y - near.y, (far.x - near.x) * camera.aspect) * DEGREES,
  }
}

export function strained(bend: Bend, limits: Limits): string[] {
  const parts = Object.entries(limits) as [keyof Bend, readonly [number, number]][]
  return parts
    .filter(([k, [low, high]]) => !(bend[k] >= low && bend[k] <= high))
    .map(([k]) => `${k} ${Math.round(bend[k])}`)
}
