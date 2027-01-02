import { Quaternion, Vector3 } from 'three'
import { COUNT } from './skeleton.ts'

export interface Clip {
  name: string
  first: number
  frames: number
  loop: boolean
  duration: number
  gun: boolean
  speed: number
  dir: number
  turn: number
  curve: number[]
  fall: number
  land: number
  slide: number
  src: string
  derived: boolean
}

export interface Motion {
  set: string
  rest: Vector3[]
  clips: Map<string, Clip>
  grip: Quaternion[]
  loose: Quaternion[]
  holdL: Quaternion
  holdR: Quaternion
  fore: Vector3
  pos: Float32Array
  rot: Float32Array
  weight: Float32Array
}

export interface Pose {
  q: Float32Array
  hips: Vector3
  gun: Vector3
  gunQ: Quaternion
  down: [number, number]
  hold: number
}

type Raw = Record<string, unknown>

export const ROT = (COUNT + 1) * 4

export const makePose = (): Pose => {
  const q = new Float32Array(COUNT * 4)
  for (let i = 0; i < COUNT; i++) q[i * 4 + 3] = 1
  return { q, hips: new Vector3(), gun: new Vector3(), gunQ: new Quaternion(), down: [0, 0], hold: 1 }
}

export function copyPose(out: Pose, a: Pose): Pose {
  out.q.set(a.q)
  out.hips.copy(a.hips)
  out.gun.copy(a.gun)
  out.gunQ.copy(a.gunQ)
  out.down[0] = a.down[0]
  out.down[1] = a.down[1]
  out.hold = a.hold
  return out
}

const num = (r: Raw, k: string, d = 0): number => (typeof r[k] === 'number' ? r[k] : d)
const str = (r: Raw, k: string): string => (typeof r[k] === 'string' ? r[k] : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [])
const rec = (v: unknown): Raw => (typeof v === 'object' && v !== null ? (v as Raw) : {})
const nums = (v: unknown): number[] => list(v).map((x) => (typeof x === 'number' ? x : 0))

function widen(src: Int16Array): Float32Array {
  const out = new Float32Array(src.length)
  for (let i = 0; i < src.length; i++) out[i] = src[i] / 32767
  return out
}

export const isMotion = (bytes: ArrayBuffer): boolean =>
  bytes.byteLength > 8 && new DataView(bytes).getUint32(0) === 0x53464d31

export function parseMotion(bytes: ArrayBuffer): Motion {
  const view = new DataView(bytes)
  if (!isMotion(bytes)) throw Error('not a soldier motion file')
  const size = view.getUint32(4, true)
  const head = rec(JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, size))))
  const n = num(head, 'frames')
  let at = 8 + size
  const pos = new Float32Array(bytes.slice(at, at + n * 24))
  at += n * 24
  const rot = widen(new Int16Array(bytes.slice(at, at + n * ROT * 2)))
  at += n * ROT * 2
  const weight = widen(new Int16Array(bytes.slice(at, at + n * 6)))
  const clips = new Map<string, Clip>()
  for (const item of list(head.clips)) {
    const r = rec(item)
    const clip: Clip = {
      name: str(r, 'name'),
      first: num(r, 'first'),
      frames: num(r, 'frames'),
      loop: r.loop === true,
      duration: num(r, 'duration', 1),
      gun: r.gun === true,
      speed: num(r, 'speed'),
      dir: num(r, 'dir'),
      turn: num(r, 'turn'),
      curve: nums(r.curve),
      fall: num(r, 'fall'),
      land: num(r, 'land'),
      slide: num(r, 'slide'),
      src: str(r, 'src'),
      derived: r.derived === true,
    }
    clips.set(clip.name, clip)
  }
  const hands = rec(head.hands)
  const hold = rec(head.hold)
  const quats = (v: unknown): Quaternion[] => list(v).map((q) => new Quaternion().fromArray(nums(q)).normalize())
  return {
    set: str(head, 'set'),
    rest: list(head.rest).map((v) => new Vector3().fromArray(nums(v))),
    clips,
    grip: quats(hands.grip),
    loose: quats(hands.loose),
    holdL: new Quaternion().fromArray(nums(hold.left)).normalize(),
    holdR: new Quaternion().fromArray(nums(hold.right)).normalize(),
    fore: new Vector3().fromArray(nums(hold.fore)),
    pos,
    rot,
    weight,
  }
}

export function clipOf(m: Motion, name: string): Clip {
  const c = m.clips.get(name)
  if (!c) throw Error(`motion set ${m.set} lacks ${name}`)
  return c
}

const keys = [0, 0, 0, 0]
const coef = [0, 0, 0, 0]

function locate(c: Clip, u: number): void {
  const n = c.frames
  const x = c.loop ? (u - Math.floor(u)) * n : Math.min(1, Math.max(0, u)) * (n - 1)
  const i = Math.min(n - 1, Math.floor(x))
  const t = x - i
  for (let k = 0; k < 4; k++) {
    const j = i + k - 1
    keys[k] = c.first + (c.loop ? (j + n) % n : Math.min(n - 1, Math.max(0, j)))
  }
  const t2 = t * t
  const t3 = t2 * t
  coef[0] = -0.5 * t3 + t2 - 0.5 * t
  coef[1] = 1.5 * t3 - 2.5 * t2 + 1
  coef[2] = -1.5 * t3 + 2 * t2 + 0.5 * t
  coef[3] = 0.5 * t3 - 0.5 * t2
}

function spline(a: Float32Array, stride: number, o: number): number {
  return (
    a[keys[0] * stride + o] * coef[0] +
    a[keys[1] * stride + o] * coef[1] +
    a[keys[2] * stride + o] * coef[2] +
    a[keys[3] * stride + o] * coef[3]
  )
}

function sign(a: Float32Array, k: number, o: number): number {
  const p = keys[k] * ROT + o
  const r = keys[1] * ROT + o
  return a[p] * a[r] + a[p + 1] * a[r + 1] + a[p + 2] * a[r + 2] + a[p + 3] * a[r + 3] < 0 ? -coef[k] : coef[k]
}

const tmp = new Float32Array(4)

function splineQ(a: Float32Array, o: number): Float32Array {
  const c0 = sign(a, 0, o)
  const c2 = sign(a, 2, o)
  const c3 = sign(a, 3, o)
  let len = 0
  for (let k = 0; k < 4; k++) {
    const v =
      a[keys[0] * ROT + o + k] * c0 +
      a[keys[1] * ROT + o + k] * coef[1] +
      a[keys[2] * ROT + o + k] * c2 +
      a[keys[3] * ROT + o + k] * c3
    tmp[k] = v
    len += v * v
  }
  len = 1 / Math.sqrt(len || 1)
  for (let k = 0; k < 4; k++) tmp[k] *= len
  return tmp
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

export function sample(m: Motion, c: Clip, u: number, out: Pose): Pose {
  locate(c, u)
  for (let b = 0; b < COUNT; b++) out.q.set(splineQ(m.rot, b * 4), b * 4)
  out.hips.set(spline(m.pos, 6, 0), spline(m.pos, 6, 1), spline(m.pos, 6, 2))
  if (c.gun) {
    out.gun.set(spline(m.pos, 6, 3), spline(m.pos, 6, 4), spline(m.pos, 6, 5))
    out.gunQ.fromArray(splineQ(m.rot, COUNT * 4))
  }
  out.down[0] = clamp01(spline(m.weight, 3, 0))
  out.down[1] = clamp01(spline(m.weight, 3, 1))
  out.hold = clamp01(spline(m.weight, 3, 2))
  return out
}

function mixQ(out: Float32Array, o: number, src: ArrayLike<number>, s: number, w: number): void {
  const d = out[o] * src[s] + out[o + 1] * src[s + 1] + out[o + 2] * src[s + 2] + out[o + 3] * src[s + 3]
  const k = d < 0 ? -w : w
  const j = 1 - w
  const x = out[o] * j + src[s] * k
  const y = out[o + 1] * j + src[s + 1] * k
  const z = out[o + 2] * j + src[s + 2] * k
  const q = out[o + 3] * j + src[s + 3] * k
  const l = 1 / Math.sqrt(x * x + y * y + z * z + q * q || 1)
  out[o] = x * l
  out[o + 1] = y * l
  out[o + 2] = z * l
  out[o + 3] = q * l
}

function mixBones(out: Pose, b: Pose, w: number, from = 0, to = COUNT): void {
  if (w <= 0) return
  for (let i = from; i < to; i++) mixQ(out.q, i * 4, b.q, i * 4, w)
}

const h0 = new Quaternion()
const h1 = new Quaternion()
const s1 = new Quaternion()
const c1 = new Quaternion()
const o1 = new Quaternion()
const carried = new Float32Array(4)

export function mixUpper(out: Pose, b: Pose, w: number, to: number, spine = 1): void {
  if (w <= 0) return
  const ws = w * spine
  h0.fromArray(out.q, 0)
  h1.fromArray(b.q, 0)
  o1.copy(h0)
  for (let i = 1; i < 4; i++) {
    o1.multiply(c1.fromArray(out.q, i * 4))
    h1.multiply(c1.fromArray(b.q, i * 4))
    s1.slerpQuaternions(o1, h1, i === 3 ? w * Math.max(spine, 0.85) : ws)
    c1.copy(h0).invert().multiply(s1).toArray(carried, 0)
    out.q.set(carried, i * 4)
    h0.copy(s1)
  }
  mixBones(out, b, w, 4, to)
  out.gun.lerp(b.gun, w)
  out.gunQ.slerp(b.gunQ, w)
  out.hold += (b.hold - out.hold) * w
}

export function mixPose(out: Pose, b: Pose, w: number, gun = true): void {
  if (w <= 0) return
  mixBones(out, b, w)
  out.hips.lerp(b.hips, w)
  out.down[0] += (b.down[0] - out.down[0]) * w
  out.down[1] += (b.down[1] - out.down[1]) * w
  if (!gun) return
  out.gun.lerp(b.gun, w)
  out.gunQ.slerp(b.gunQ, w)
  out.hold += (b.hold - out.hold) * w
}

const qa = new Quaternion()
const qb = new Quaternion()
const ID = new Quaternion()

export function addPose(out: Pose, b: Pose, weights: ArrayLike<number>, w: number): void {
  for (let i = 0; i < COUNT; i++) {
    const k = weights[i] * w
    if (k <= 0) continue
    qa.fromArray(b.q, i * 4)
    if (k !== 1) qa.copy(qb.copy(ID).slerp(qa, k))
    qb.fromArray(out.q, i * 4)
      .premultiply(qa)
      .normalize()
      .toArray(out.q, i * 4)
  }
}
