import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Blow } from '../../sim/kinds.ts'
import { curve } from '../arms/curve.ts'
import type { ViewKick } from '../arms/feel.ts'
import { clamp } from '../arms/spring.ts'
import type { P } from '../arms/track.ts'

interface Beat {
  t: number
  at: P
  arm: P
  thumb: P
  lean?: number
}

interface Placed {
  t: number
  row: readonly number[]
}

export type Track = readonly Placed[]

const LEAN = 46
const RAD = Math.PI / 180

const arm = new Vector3(),
  thumb = new Vector3(),
  blade = new Vector3(),
  back = new Vector3(),
  flat = new Vector3(),
  basis = new Matrix4(),
  turn = new Quaternion()

function turnOf(b: Beat): Quaternion {
  const lean = (b.lean ?? LEAN) * RAD
  arm.set(...b.arm).normalize()
  thumb.set(...b.thumb)
  thumb.addScaledVector(arm, -thumb.dot(arm)).normalize()
  blade.copy(arm).multiplyScalar(Math.cos(lean)).addScaledVector(thumb, Math.sin(lean))
  back.copy(thumb).multiplyScalar(Math.cos(lean)).addScaledVector(arm, -Math.sin(lean))
  flat.crossVectors(blade, back)
  return turn.setFromRotationMatrix(basis.makeBasis(flat, blade, back))
}

export const seatOf = (arm: P, thumb: P, lean: number): Quaternion =>
  turnOf({ t: 0, at: [0, 0, 0], arm, thumb, lean }).clone()

export function track(beats: readonly Beat[]): Track {
  const before = new Quaternion()
  return beats.map((b, i) => {
    const q = turnOf(b)
    if (i > 0 && q.dot(before) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
    before.copy(q)
    return { t: b.t, row: [...b.at, q.x, q.y, q.z, q.w] }
  })
}

export interface Place {
  at: Vector3
  turn: Quaternion
}

export const place = (): Place => ({ at: new Vector3(), turn: new Quaternion() })

const row = [0, 0, 0, 0, 0, 0, 0]

export function along(keys: Track, t: number, out: Place): Place {
  const n = keys.length
  let i = 0
  while (i < n - 2 && t > keys[i + 1].t) i++
  const to = Math.min(i + 1, n - 1)
  const h = keys[to].t - keys[i].t
  const u = h > 0 ? clamp((t - keys[i].t) / h, 0, 1) : 1
  for (let c = 0; c < 7; c++) {
    const at = (k: number): number => keys[clamp(k, 0, n - 1)].row[c]
    const step = (k: number): number =>
      k < 0 || k >= n - 1 ? 0 : (at(k + 1) - at(k)) / Math.max(keys[k + 1].t - keys[k].t, 1e-6)
    row[c] = curve(at, step, i, to, u, h)
  }
  out.at.set(row[0], row[1], row[2])
  out.turn.set(row[3], row[4], row[5], row[6]).normalize()
  return out
}

export function begun(keys: Track, from: Place): Track {
  const first = keys[1].row
  const { at, turn: q } = from
  const s = q.x * first[3] + q.y * first[4] + q.z * first[5] + q.w * first[6] < 0 ? -1 : 1
  return [{ t: 0, row: [at.x, at.y, at.z, q.x * s, q.y * s, q.z * s, q.w * s] }, ...keys.slice(1)]
}

const HOLD: Omit<Beat, 't'> = {
  at: [0.178, -0.15, -0.47],
  arm: [-0.56, 0.3, -0.77],
  thumb: [0.58, 0.85, 0.1],
  lean: 46,
}
const RUN: Omit<Beat, 't'> = { at: [0.2, -0.2, -0.45], arm: [-0.6, 0.34, -0.72], thumb: [0.15, 0.95, 0.2], lean: 52 }

export const HELD: Track = track([{ t: 0, ...HOLD }])
export const RUNNING: Track = track([{ t: 0, ...RUN }])

export const DRAWN: Track = track([
  { t: 0, at: [0.36, -0.46, -0.3], arm: [-0.1, 0.5, -0.85], thumb: [0.6, 0.6, 0.4], lean: 60 },
  { t: 0.3, at: [0.33, -0.25, -0.38], arm: [-0.2, 0.55, -0.8], thumb: [0.5, 0.7, 0.4], lean: 60 },
  { t: 0.58, at: [0.215, -0.13, -0.45], arm: [-0.45, 0.42, -0.79], thumb: [0.5, 0.8, 0.2], lean: 52 },
  { t: 0.8, at: [0.176, -0.156, -0.475], arm: [-0.57, 0.27, -0.78], thumb: [0.55, 0.87, 0.1], lean: 44 },
  { t: 1, ...HOLD },
])

const SLASH = track([
  { t: 0, ...HOLD },
  { t: 0.075, at: [0.33, -0.05, -0.42], arm: [0.1, 0.62, -0.78], thumb: [0.8, 0.25, 0.5], lean: 58 },
  { t: 0.118, at: [0.25, -0.045, -0.53], arm: [-0.22, 0.34, -0.91], thumb: [0.84, 0.45, 0.1], lean: 56 },
  { t: 0.15, at: [0.04, -0.1, -0.57], arm: [-0.45, 0.14, -0.88], thumb: [0.84, 0.5, -0.3], lean: 46 },
  { t: 0.185, at: [-0.13, -0.17, -0.51], arm: [-0.74, 0.0, -0.67], thumb: [0.6, 0.66, -0.5], lean: 36 },
  { t: 0.25, at: [-0.22, -0.265, -0.43], arm: [-0.9, -0.05, -0.42], thumb: [0.3, 0.8, -0.5], lean: 36 },
  { t: 0.33, at: [-0.15, -0.315, -0.43], arm: [-0.84, 0.1, -0.54], thumb: [0.1, 0.95, -0.2], lean: 44 },
  { t: 0.48, at: [0.14, -0.235, -0.47], arm: [-0.56, 0.27, -0.78], thumb: [0.2, 0.95, 0], lean: 46 },
  { t: 0.62, ...HOLD },
])

const RETURN = track([
  { t: 0, ...HOLD },
  { t: 0.08, at: [-0.09, -0.135, -0.43], arm: [-0.84, 0.28, -0.46], thumb: [-0.1, 0.7, 0.7], lean: 56 },
  { t: 0.12, at: [-0.05, -0.1, -0.52], arm: [-0.5, 0.2, -0.84], thumb: [-0.75, 0.55, 0.3], lean: 56 },
  { t: 0.15, at: [0.08, -0.105, -0.57], arm: [-0.12, 0.12, -0.98], thumb: [-0.92, 0.38, 0.1], lean: 48 },
  { t: 0.185, at: [0.25, -0.13, -0.52], arm: [0.28, 0.08, -0.95], thumb: [-0.88, 0.44, -0.2], lean: 38 },
  { t: 0.25, at: [0.36, -0.2, -0.43], arm: [0.48, 0.1, -0.87], thumb: [-0.8, 0.55, -0.3], lean: 38 },
  { t: 0.34, at: [0.31, -0.24, -0.44], arm: [-0.05, 0.27, -0.96], thumb: [-0.3, 0.92, 0], lean: 44 },
  { t: 0.56, ...HOLD },
])

const STAB = track([
  { t: 0, ...HOLD },
  { t: 0.13, at: [0.28, -0.15, -0.35], arm: [-0.62, 0.12, -0.77], thumb: [0.72, 0.7, 0], lean: 34 },
  { t: 0.215, at: [0.285, -0.15, -0.32], arm: [-0.63, 0.1, -0.77], thumb: [0.74, 0.68, 0], lean: 34 },
  { t: 0.28, at: [0.07, -0.118, -0.62], arm: [-0.47, 0.11, -0.88], thumb: [0.84, 0.44, 0], lean: 32 },
  { t: 0.36, at: [0.06, -0.112, -0.635], arm: [-0.47, 0.12, -0.88], thumb: [0.84, 0.42, 0], lean: 32 },
  { t: 0.5, at: [0.2, -0.175, -0.46], arm: [-0.5, 0.18, -0.85], thumb: [0.5, 0.86, 0], lean: 38 },
  { t: 0.64, at: [0.21, -0.2, -0.46], arm: [-0.52, 0.26, -0.81], thumb: [0.35, 0.92, 0], lean: 44 },
  { t: 0.84, ...HOLD },
])

const QUICK = track([
  { t: 0, at: [0.46, -0.4, -0.3], arm: [0.05, 0.7, -0.7], thumb: [0.75, 0.25, 0.6], lean: 58 },
  { t: 0.045, at: [0.43, -0.25, -0.33], arm: [0.1, 0.7, -0.7], thumb: [0.78, 0.25, 0.55], lean: 58 },
  { t: 0.095, at: [0.335, -0.055, -0.42], arm: [0.08, 0.6, -0.79], thumb: [0.8, 0.25, 0.5], lean: 58 },
  { t: 0.138, at: [0.24, -0.045, -0.53], arm: [-0.22, 0.34, -0.91], thumb: [0.84, 0.45, 0.1], lean: 56 },
  { t: 0.17, at: [0.03, -0.1, -0.57], arm: [-0.45, 0.14, -0.88], thumb: [0.84, 0.5, -0.3], lean: 46 },
  { t: 0.205, at: [-0.14, -0.17, -0.51], arm: [-0.74, 0.0, -0.67], thumb: [0.6, 0.66, -0.5], lean: 36 },
  { t: 0.275, at: [-0.24, -0.27, -0.42], arm: [-0.9, -0.05, -0.42], thumb: [0.3, 0.8, -0.5], lean: 36 },
  { t: 0.34, at: [-0.2, -0.5, -0.32], arm: [-0.84, 0.1, -0.54], thumb: [0.1, 0.95, -0.2], lean: 44 },
])

export const CUTS: Record<Blow, Track> = { quick: QUICK, slash: SLASH, return: RETURN, stab: STAB, hack: SLASH }
export const QUICK_IN = 0.09
export const QUICK_OUT = 0.34

const shove = (pitch: number, yaw: number, roll: number): ViewKick => ({
  pitch,
  yaw,
  roll,
  hold: 0.05,
  rate: 11,
  pattern: [[1, 1]],
  loop: 0,
})
export const SHOVES: Record<Blow, ViewKick> = {
  quick: shove(-0.006, 0.014, 0.022),
  slash: shove(-0.006, 0.012, 0.02),
  return: shove(-0.004, -0.012, -0.02),
  stab: shove(0.008, 0.004, 0.008),
  hack: shove(-0.006, 0.012, 0.02),
}
