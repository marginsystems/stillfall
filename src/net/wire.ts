import type { Vec3 } from '../sim/level.ts'
import { clamp, wrap } from '../sim/vec.ts'

const TURN = Math.PI * 2
const PLACE = 400
const TILT = 32767
const WAY = 32767

const short = (v: number): number => Math.round(clamp(v, -32768, 32767))
const sign = (v: number): number => (v < 0 ? -1 : 1)

export const packYaw = (yaw: number): number => Math.round((wrap(yaw) / TURN + 0.5) * 65536) & 0xffff
export const openYaw = (v: number): number => (v / 65536 - 0.5) * TURN
export const packPitch = (pitch: number): number => short((pitch / (Math.PI / 2)) * TILT)
export const openPitch = (v: number): number => (v / TILT) * (Math.PI / 2)

export interface Writer {
  u8(v: number): void
  i8(v: number): void
  u16(v: number): void
  i16(v: number): void
  u32(v: number): void
  f32(v: number): void
  place(v: Vec3): void
  way(v: Vec3): void
  share(v: number): void
  bytes(v: Uint8Array): void
  boxed(size: 1 | 2, fill: () => void): void
  done(): Uint8Array<ArrayBuffer>
}

export function createWriter(size = 1024): Writer {
  let room = new Uint8Array(size)
  let view = new DataView(room.buffer)
  let at = 0
  const take = (n: number): number => {
    if (at + n > room.length) {
      const more = new Uint8Array(Math.max(room.length * 2, at + n))
      more.set(room)
      room = more
      view = new DataView(room.buffer)
    }
    at += n
    return at - n
  }
  const put = (n: number, write: (to: DataView, at: number) => void): void => {
    const start = take(n)
    write(view, start)
  }
  const w: Writer = {
    u8: (v) => put(1, (to, i) => to.setUint8(i, v)),
    i8: (v) => put(1, (to, i) => to.setInt8(i, v)),
    u16: (v) => put(2, (to, i) => to.setUint16(i, v)),
    i16: (v) => put(2, (to, i) => to.setInt16(i, v)),
    u32: (v) => put(4, (to, i) => to.setUint32(i, v)),
    f32: (v) => put(4, (to, i) => to.setFloat32(i, v)),
    place(v) {
      for (const n of v) w.i16(short(n * PLACE))
    },
    way(v) {
      const s = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) || 1
      let x = v[0] / s
      let z = v[2] / s
      if (v[1] < 0) [x, z] = [(1 - Math.abs(z)) * sign(x), (1 - Math.abs(x)) * sign(z)]
      w.i16(short(x * WAY))
      w.i16(short(z * WAY))
    },
    share: (v) => w.u8(Math.round(clamp(v, 0, 1) * 255)),
    bytes(v) {
      const start = take(v.length)
      room.set(v, start)
    },
    boxed(size, fill) {
      const start = take(size)
      fill()
      const length = at - start - size
      if (size === 1) view.setUint8(start, length)
      else view.setUint16(start, length)
    },
    done: () => room.slice(0, at),
  }
  return w
}

export interface Reader {
  readonly left: number
  u8(): number
  i8(): number
  u16(): number
  i16(): number
  u32(): number
  f32(): number
  place(): Vec3
  way(): Vec3
  share(): number
  box(length: number): Reader
}

export function createReader(bytes: Uint8Array): Reader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0
  const take = (n: number): number => {
    if (at + n > view.byteLength) throw RangeError('The message is too short')
    at += n
    return at - n
  }
  const r: Reader = {
    get left() {
      return view.byteLength - at
    },
    u8: () => view.getUint8(take(1)),
    i8: () => view.getInt8(take(1)),
    u16: () => view.getUint16(take(2)),
    i16: () => view.getInt16(take(2)),
    u32: () => view.getUint32(take(4)),
    f32() {
      const v = view.getFloat32(take(4))
      if (!Number.isFinite(v)) throw RangeError('The message holds a number that is none')
      return v
    },
    place: () => [r.i16() / PLACE, r.i16() / PLACE, r.i16() / PLACE],
    way() {
      let x = r.i16() / WAY
      let z = r.i16() / WAY
      const y = 1 - Math.abs(x) - Math.abs(z)
      if (y < 0) [x, z] = [(1 - Math.abs(z)) * sign(x), (1 - Math.abs(x)) * sign(z)]
      const l = Math.hypot(x, y, z) || 1
      return [x / l, y / l, z / l]
    },
    share: () => r.u8() / 255,
    box(length) {
      const start = take(length)
      return createReader(bytes.subarray(start, start + length))
    },
  }
  return r
}
