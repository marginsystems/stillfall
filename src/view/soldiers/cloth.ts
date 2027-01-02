import { Bone, Matrix4, Quaternion, Vector3 } from 'three'
import type { Rig } from './rig.ts'
import { B } from './skeleton.ts'

export interface Chain {
  bone: number
  joints: Vector3[]
  ring: number
  hold: number
  face: boolean
}

export interface Cloth {
  chains: readonly Chain[]
  bones: Bone[][]
  at: Vector3[][]
  was: Vector3[][]
  v: Vector3[][]
  fresh: boolean
}

interface Limb {
  a: number
  b: number
  r: number
}

const LIMBS: readonly Limb[] = [
  { a: B.lThigh, b: B.lShin, r: 0.105 },
  { a: B.lShin, b: B.lFoot, r: 0.085 },
  { a: B.rThigh, b: B.rShin, r: 0.105 },
  { a: B.rShin, b: B.rFoot, r: 0.085 },
]
const GRAVITY = 9.8
const LONGEST = 1 / 45
const ROUNDS = 4
const SIDEWAYS = 1.06
const DRAG = 2.6
const FAR = 1.2

export const readChains = (raw: unknown): Chain[] =>
  (Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []).map((c) => ({
    bone: typeof c.bone === 'number' ? c.bone : 0,
    joints: (Array.isArray(c.joints) ? (c.joints as number[][]) : []).map((p) => new Vector3().fromArray(p)),
    ring: typeof c.ring === 'number' ? c.ring : -1,
    hold: typeof c.hold === 'number' ? c.hold : 0.1,
    face: c.face === true,
  }))

export function hang(chains: readonly Chain[], bones: readonly Bone[], rest: readonly Vector3[]): [Cloth, Bone[]] {
  const all: Bone[] = []
  const own = chains.map((c) => {
    let up = bones[c.bone]
    let from = rest[c.bone]
    return c.joints.slice(0, -1).map((p) => {
      const b = new Bone()
      b.position.copy(p).sub(from)
      up.add(b)
      up = b
      from = p
      all.push(b)
      return b
    })
  })
  const copy = (): Vector3[][] => chains.map((c) => c.joints.map(() => new Vector3()))
  return [{ chains, bones: own, at: copy(), was: copy(), v: copy(), fresh: true }, all]
}

const world = new Matrix4()
const turn = new Quaternion()
const boneQ = new Quaternion()
const up = new Quaternion()
const q = new Quaternion()
const d = new Vector3()
const e = new Vector3()
const g = new Vector3()
const p0 = new Vector3()
const p1 = new Vector3()
const ends: [Vector3, Vector3][] = LIMBS.map(() => [new Vector3(), new Vector3()])

function goal(c: Chain, j: number, rig: Rig, out: Vector3): Vector3 {
  return out
    .copy(c.joints[j])
    .sub(rig.rest[c.bone])
    .applyQuaternion(rig.wq[c.bone])
    .add(rig.wp[c.bone])
    .applyMatrix4(world)
}

function keepOut(p: Vector3, floor: number): void {
  for (let i = 0; i < LIMBS.length; i++) {
    const [a, b] = ends[i]
    d.subVectors(b, a)
    const t = Math.min(1, Math.max(0, e.subVectors(p, a).dot(d) / d.lengthSq()))
    e.copy(a).addScaledVector(d, t)
    g.subVectors(p, e)
    const far = g.length()
    const { r } = LIMBS[i]
    if (far < r && far > 1e-5) p.addScaledVector(g, (r - far) / far)
  }
  if (p.y < floor + 0.03) p.y = floor + 0.03
}

function keepOff(c: Chain, j: number, rig: Rig, p: Vector3): void {
  d.set(0, 0, 1).applyQuaternion(rig.wq[c.bone]).transformDirection(world)
  const deep = d.dot(g.subVectors(p, goal(c, j, rig, p0)))
  if (deep < 0) p.addScaledVector(d, -deep)
}

function pull(a: Vector3, b: Vector3, length: number, share: number): void {
  d.subVectors(b, a)
  const now = d.length() || 1e-6
  d.multiplyScalar((now - length) / now)
  a.addScaledVector(d, 1 - share)
  b.addScaledVector(d, -share)
}

function step(cloth: Cloth, rig: Rig, dt: number, wind: Vector3, floor: number): void {
  const { chains, at, was, v } = cloth
  const calm = Math.exp(-DRAG * dt)
  chains.forEach((c, i) => {
    for (let j = 0; j < c.joints.length; j++) {
      const p = at[i][j]
      was[i][j].copy(p)
      if (j === 0) {
        goal(c, 0, rig, p)
        continue
      }
      const loose = j / (c.joints.length - 1)
      v[i][j].y -= GRAVITY * dt
      v[i][j].addScaledVector(wind, loose * dt)
      p.addScaledVector(v[i][j], dt)
      goal(c, j, rig, p0)
      p.lerp(p0, 1 - Math.exp(-c.hold * (1.6 - loose) * 60 * dt))
    }
  })
  for (let k = 0; k < ROUNDS; k++) {
    chains.forEach((c, i) => {
      for (let j = 1; j < c.joints.length; j++) {
        pull(at[i][j - 1], at[i][j], c.joints[j].distanceTo(c.joints[j - 1]), j === 1 ? 1 : 0.5)
        if (j === 1) goal(c, 0, rig, at[i][0])
        if (c.face) keepOff(c, j, rig, at[i][j])
        else keepOut(at[i][j], floor)
      }
      if (c.ring < 0) return
      const next = chains[c.ring]
      for (let j = 1; j < Math.min(c.joints.length, next.joints.length); j++) {
        const wide = c.joints[j].distanceTo(next.joints[j]) * SIDEWAYS
        if (at[i][j].distanceTo(at[c.ring][j]) > wide) pull(at[i][j], at[c.ring][j], wide, 0.5)
      }
    })
  }
  chains.forEach((c, i) => {
    for (let j = 1; j < c.joints.length; j++)
      v[i][j].subVectors(at[i][j], was[i][j]).divideScalar(dt).clampLength(0, 9).multiplyScalar(calm)
  })
}

export function sway(cloth: Cloth, rig: Rig, root: Matrix4, dt: number, wind: Vector3, floor: number): void {
  world.copy(root)
  const { chains, at, v, bones } = cloth
  LIMBS.forEach((l, i) => {
    ends[i][0].copy(rig.wp[l.a]).applyMatrix4(world)
    ends[i][1].copy(rig.wp[l.b]).applyMatrix4(world)
  })
  if (!cloth.fresh && chains.length && goal(chains[0], 0, rig, p1).distanceTo(at[0][0]) > FAR) cloth.fresh = true
  if (cloth.fresh) {
    chains.forEach((c, i) => {
      for (let j = 0; j < c.joints.length; j++) {
        goal(c, j, rig, at[i][j])
        v[i][j].set(0, 0, 0)
      }
    })
    cloth.fresh = false
  }
  if (dt > 1e-5) {
    const n = Math.min(6, Math.ceil(dt / LONGEST))
    for (let k = 0; k < n; k++) step(cloth, rig, Math.min(dt / n, LONGEST), wind, floor)
  }
  turn.setFromRotationMatrix(world).invert()
  chains.forEach((c, i) => {
    up.copy(rig.wq[c.bone])
    for (let j = 0; j < bones[i].length; j++) {
      d.subVectors(c.joints[j + 1], c.joints[j])
        .normalize()
        .applyQuaternion(up)
      e.subVectors(at[i][j + 1], at[i][j])
        .normalize()
        .applyQuaternion(turn)
      boneQ.copy(up).premultiply(q.setFromUnitVectors(d, e))
      bones[i][j].quaternion.copy(q.copy(up).invert().multiply(boneQ))
      up.copy(boneQ)
    }
  })
}
