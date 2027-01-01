const SIDES = ['Left', 'Right']

export const BONES: readonly string[] = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  ...SIDES.flatMap((s) => [s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand']),
  ...SIDES.flatMap((s) => [s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase']),
]

export const FINGERS: readonly string[] = SIDES.flatMap((s) =>
  ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((k) => `${s}Hand${f}${k}`)),
)

export const COUNT = BONES.length

export const PARENT: readonly number[] = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20]

export const B = {
  hips: 0,
  spine: 1,
  spine1: 2,
  chest: 3,
  neck: 4,
  head: 5,
  lShoulder: 6,
  lArm: 7,
  lFore: 8,
  lHand: 9,
  rShoulder: 10,
  rArm: 11,
  rFore: 12,
  rHand: 13,
  lThigh: 14,
  lShin: 15,
  lFoot: 16,
  lToe: 17,
  rThigh: 18,
  rShin: 19,
  rFoot: 20,
  rToe: 21,
} as const

export const SPINE: readonly number[] = [B.spine, B.spine1, B.chest]
export const UPPER_END = 14

export interface Limb {
  root: number
  mid: number
  end: number
  side: number
}

export const ARMS: readonly [Limb, Limb] = [
  { root: B.lArm, mid: B.lFore, end: B.lHand, side: 1 },
  { root: B.rArm, mid: B.rFore, end: B.rHand, side: -1 },
]

export const LEGS: readonly [Limb, Limb] = [
  { root: B.lThigh, mid: B.lShin, end: B.lFoot, side: 1 },
  { root: B.rThigh, mid: B.rShin, end: B.rFoot, side: -1 },
]
