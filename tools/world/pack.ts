import type { MeshInfo } from '../../src/view/world/format.ts'
import { CELLS, SHEET } from './decals.ts'
import { add, cross, mad, norm } from './math.ts'
import type { V } from './math.ts'
import type { Batch, Chart } from './mesh.ts'
import type { Decal, Leaf } from './site.ts'

export const PAD = 3
export type Slot = [x: number, y: number, w: number, h: number]

function tryPack(charts: Chart[], k: number, size: number): Slot[] | null {
  const order = charts
    .map((c, i) => ({
      i,
      w: Math.max(3, Math.ceil(c.w * c.density * k)),
      h: Math.max(3, Math.ceil(c.h * c.density * k)),
    }))
    .sort((a, b) => b.h - a.h || b.w - a.w || a.i - b.i)
  const slots: Slot[] = []
  const shelves: { y: number; h: number; x: number }[] = []
  let y = 0
  for (const c of order) {
    const w = c.w + PAD * 2
    const h = c.h + PAD * 2
    if (w > size) return null
    let shelf = shelves.find((r) => r.x + w <= size && r.h >= h && r.h <= h * 1.5 + 6)
    if (!shelf) {
      if (y + h > size) return null
      shelf = { y, h, x: 0 }
      shelves.push(shelf)
      y += h
    }
    slots[c.i] = [shelf.x + PAD, shelf.y + PAD, c.w, c.h]
    shelf.x += w
  }
  return slots
}

export function packAtlas(charts: Chart[], size: number, most: number): { slots: Slot[]; density: number } {
  let lo = 2
  let hi = most
  if (!tryPack(charts, hi, size)) {
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2
      if (tryPack(charts, mid, size)) lo = mid
      else hi = mid
    }
  } else lo = hi
  const slots = tryPack(charts, lo, size)
  if (!slots) throw Error('light atlas too small')
  return { slots, density: lo }
}

export function lightUv(b: Batch, charts: Chart[], slots: Slot[], size: number): Float32Array {
  const out = new Float32Array(b.chart.length * 2)
  b.chart.forEach((c, i) => {
    const [x, y, w, h] = slots[c]
    const u = Math.min(1, Math.max(0, b.spot[i * 2] / charts[c].w))
    const v = Math.min(1, Math.max(0, b.spot[i * 2 + 1] / charts[c].h))
    out[i * 2] = (x + 0.5 + u * (w - 1)) / size
    out[i * 2 + 1] = (y + 0.5 + v * (h - 1)) / size
  })
  return out
}

export const empty = (): Batch => ({ pos: [], nor: [], uv: [], tint: [], info: [], chart: [], spot: [], index: [] })

function card(b: Batch, c: V[], n: V, uv: number[], tint: number[], info: number[]): void {
  const i = b.pos.length / 3
  for (let k = 0; k < 4; k++) {
    b.pos.push(...c[k])
    b.nor.push(...n)
    b.uv.push(uv[k * 2], uv[k * 2 + 1])
    b.tint.push(...tint)
    b.info.push(...info)
  }
  b.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
}

export function decalBatch(list: Decal[]): Batch {
  const b = empty()
  for (const d of list) {
    const [x, y, w, h] = CELLS[d.cell]
    const u0 = (x + 2) / SHEET
    const u1 = (x + w - 2) / SHEET
    const v0 = (y + 2) / SHEET
    const v1 = (y + h - 2) / SHEET
    const at = (s: number, t: number): V => mad(mad(d.at, d.u, s), d.v, t)
    card(
      b,
      [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)],
      norm(cross(d.u, d.v)),
      [u0, v1, u1, v1, u1, v0, u0, v0],
      [...d.tint, d.alpha],
      [0, d.room + 1, 0, 0],
    )
  }
  return b
}

export function leafBatch(list: Leaf[]): Batch {
  const b = empty()
  for (const l of list) {
    const r: V = [(Math.cos(l.yaw) * l.w) / 2, 0, (-Math.sin(l.yaw) * l.w) / 2]
    const up: V = [0, l.h, 0]
    const a = mad(l.at, r, -1)
    const c = mad(l.at, r, 1)
    const u0 = (l.cell % 2) * 0.5
    const v0 = Math.floor(l.cell / 2) * 0.5
    const n: V = l.cell === 3 ? norm(cross(r, up)) : [0, 1, 0]
    card(
      b,
      [a, c, add(c, up), add(a, up)],
      n,
      [u0, v0 + 0.5, u0 + 0.5, v0 + 0.5, u0 + 0.5, v0, u0, v0],
      [...l.tint, l.cell === 3 ? 0 : 1],
      [l.cell, 0, 0, 0],
    )
  }
  return b
}

export function split(
  b: Batch,
  lm: Float32Array | null,
  key: (i: number) => number,
): Map<number, { b: Batch; lm: number[] }> {
  const out = new Map<number, { b: Batch; lm: number[]; map: Map<number, number> }>()
  for (let t = 0; t < b.index.length; t += 3) {
    const k = key(b.index[t])
    let o = out.get(k)
    if (!o) {
      o = { b: empty(), lm: [], map: new Map() }
      out.set(k, o)
    }
    for (let j = 0; j < 3; j++) {
      const i = b.index[t + j]
      let m = o.map.get(i)
      if (m === undefined) {
        m = o.b.pos.length / 3
        o.map.set(i, m)
        for (let q = 0; q < 3; q++) {
          o.b.pos.push(b.pos[i * 3 + q])
          o.b.nor.push(b.nor[i * 3 + q])
        }
        o.b.uv.push(b.uv[i * 2], b.uv[i * 2 + 1])
        for (let q = 0; q < 4; q++) {
          o.b.tint.push(b.tint[i * 4 + q])
          o.b.info.push(b.info[i * 4 + q])
        }
        if (lm) o.lm.push(lm[i * 2], lm[i * 2 + 1])
      }
      o.b.index.push(m)
    }
  }
  return out
}

export class Blob {
  parts: Buffer[] = []
  size = 0
  put(a: ArrayBufferView): number {
    const at = this.size
    const buf = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
    const pad = (4 - (buf.length % 4)) % 4
    this.parts.push(buf, Buffer.alloc(pad))
    this.size += buf.length + pad
    return at
  }
  bytes(): Buffer {
    return Buffer.concat(this.parts)
  }
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))

export function writeMesh(
  blob: Blob,
  kind: MeshInfo['kind'],
  group: number,
  b: Batch,
  lm: ArrayLike<number> | null,
): MeshInfo {
  const n = b.pos.length / 3
  const nor = new Int8Array(n * 4)
  const tint = new Uint8Array(n * 4)
  const info = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      nor[i * 4 + k] = Math.round(b.nor[i * 3 + k] * 127)
      tint[i * 4 + k] = byte((b.tint[i * 4 + k] / 2) * 255)
    }
    tint[i * 4 + 3] = byte(b.tint[i * 4 + 3] * 255)
    info[i * 4] = b.info[i * 4]
    info[i * 4 + 1] = b.info[i * 4 + 1]
    info[i * 4 + 2] = byte(b.info[i * 4 + 2] * 20)
    info[i * 4 + 3] = b.info[i * 4 + 3]
  }
  return {
    kind,
    group,
    vertices: n,
    count: b.index.length,
    pos: blob.put(new Float32Array(b.pos)),
    nor: blob.put(nor),
    uv: blob.put(new Float32Array(b.uv)),
    tint: blob.put(tint),
    info: blob.put(info),
    lm: lm && lm.length ? blob.put(Uint16Array.from(lm, (v) => Math.round(v * 65535))) : -1,
    idx: blob.put(n < 65536 ? new Uint16Array(b.index) : new Uint32Array(b.index)),
  }
}
