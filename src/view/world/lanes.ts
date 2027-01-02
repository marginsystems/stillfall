import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export const MARK = 0x324e414c
const HEAD = 3
const ROW = 6
export const GRAIN = 65536
export const KIND = { bytes: 1, shorts: 2, floats: 4, corners: 8, welded: 16, picture: 32 } as const
export const LINKS = 3

type Numbers = Uint8Array | Uint16Array | Float32Array

const listOf = (size: number, buffer: ArrayBuffer, at: number, length: number): Numbers => {
  if (size === KIND.bytes) return new Uint8Array(buffer, at, length)
  return size === KIND.shorts ? new Uint16Array(buffer, at, length) : new Float32Array(buffer, at, length)
}

const unfold = (code: number): number => (code >>> 1) ^ -(code & 1)

function unrollBytes(from: Uint8Array, parts: number, count: number, to: Uint8Array): void {
  let read = 0
  for (let part = 0; part < parts; part++) {
    let last = 0
    for (let i = part; i < count * parts; i += parts) to[i] = last = (last + unfold(from[read++])) & 255
  }
}

function unrollShorts(from: Uint8Array, parts: number, count: number, to: Uint16Array): void {
  for (let part = 0; part < parts; part++) {
    const low = from.subarray(part * 2 * count)
    const high = low.subarray(count)
    let last = 0
    for (let i = 0; i < count; i++) to[i * parts + part] = last = (last + unfold(low[i] | (high[i] << 8))) & 65535
  }
}

function unrollFloats(from: Uint8Array, parts: number, count: number, to: Float32Array): void {
  for (let part = 0; part < parts; part++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((lane) => from.subarray((part * 4 + lane) * count))
    let last = 0
    for (let i = 0; i < count; i++) {
      last = (last + unfold(a[i] | (b[i] << 8) | (c[i] << 16) | (d[i] << 24))) | 0
      to[i * parts + part] = last / GRAIN
    }
  }
}

function unroll(from: Uint8Array, parts: number, count: number, to: Numbers): void {
  if (to instanceof Uint8Array) unrollBytes(from, parts, count, to)
  else if (to instanceof Uint16Array) unrollShorts(from, parts, count, to)
  else unrollFloats(from, parts, count, to)
}

function unweld(from: Uint8Array, size: number, parts: number, count: number, to: Numbers): void {
  const [low, middle, high] = [0, 1, 2].map((lane) => from.subarray(lane * count))
  const links = new Uint32Array(count)
  let fresh = 0
  for (let i = 0; i < count; i++) {
    const back = low[i] | (middle[i] << 8) | (high[i] << 16)
    links[i] = (fresh - back) * parts
    if (back === 0) fresh++
  }
  const places = listOf(size, new ArrayBuffer(fresh * parts * size), 0, fresh * parts)
  unroll(from.subarray(LINKS * count), parts, fresh, places)
  let write = 0
  for (let i = 0; i < count; i++) for (let part = 0; part < parts; part++) to[write++] = places[links[i] + part]
}

export function guess(left: number, above: number, corner: number): number {
  if (corner >= Math.max(left, above)) return Math.min(left, above)
  return corner <= Math.min(left, above) ? Math.max(left, above) : left + above - corner
}

function develop(from: Uint8Array, parts: number, count: number, line: number, to: Uint8Array): void {
  for (let i = 0; i < count; i++) {
    let off = 0
    for (let part = 0; part < parts; part++) {
      const at = i * parts + part
      const up = at - line * parts
      const left = i > 0 ? to[at - parts] : 0
      const above = up >= 0 ? to[up] : 0
      off = unfold(from[part * count + i]) + (part % 3 ? off : 0)
      to[at] = guess(left, above, up >= parts ? to[up - parts] : 0) + off
    }
  }
}

export async function straighten(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [mark, rows, size] = new Uint32Array(data, 0, HEAD)
  if (mark !== MARK) return data
  await MeshoptDecoder.ready
  const table = new Uint32Array(data, HEAD * 4, rows * ROW)
  const to = new ArrayBuffer(size)
  let read = (HEAD + rows * ROW) * 4
  for (let row = 0; row < table.length; row += ROW) {
    const [kind, at, stride, count, line, length] = table.subarray(row, row + ROW)
    const from = new Uint8Array(data, read, length)
    read += length
    if (kind === KIND.corners) {
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(to, at, stride * count), count, stride, from)
      continue
    }
    if (kind === KIND.picture) {
      develop(from, stride, count, line, new Uint8Array(to, at, stride * count))
      continue
    }
    const bytes = kind & ~KIND.welded
    const parts = stride / bytes
    const list = listOf(bytes, to, at, count * parts)
    if (kind & KIND.welded) unweld(from, bytes, parts, count, list)
    else unroll(from, parts, count, list)
  }
  return to
}
