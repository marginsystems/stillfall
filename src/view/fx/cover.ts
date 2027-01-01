import { toBox } from '../../sim/collide.ts'
import type { Box } from '../../sim/collide.ts'
import type { Level, Solid } from '../../sim/level.ts'

export interface Cover {
  size: number
  half: number
  cell: number
  top: Float32Array
  shade: Float32Array
  under: Float32Array
  wet: Float32Array
}

interface Drip {
  x: number
  y: number
  z: number
  floor: number
}

const CELL = 4
const NONE: number[] = []

const blocks = (s: Solid): boolean => s.only !== 'move' && s.surface !== 'glass'

function inside(b: Box, x: number, z: number, pad = 0): boolean {
  const dx = x - b.x
  const dz = z - b.z
  return Math.abs(dx * b.cos - dz * b.sin) <= b.hx + pad && Math.abs(dx * b.sin + dz * b.cos) <= b.hz + pad
}

function rayBox(b: Box, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
  const px = ox - b.x
  const pz = oz - b.z
  let near = 0
  let end = far
  for (let axis = 0; axis < 3; axis++) {
    const o = axis === 0 ? px * b.cos - pz * b.sin : axis === 1 ? oy - b.y : px * b.sin + pz * b.cos
    const d = axis === 0 ? dx * b.cos - dz * b.sin : axis === 1 ? dy : dx * b.sin + dz * b.cos
    const h = axis === 0 ? b.hx : axis === 1 ? b.hy : b.hz
    if (Math.abs(d) < 1e-8) {
      if (o < -h || o > h) return Infinity
      continue
    }
    let t0 = (-h - o) / d
    let t1 = (h - o) / d
    if (t0 > t1) {
      const t = t0
      t0 = t1
      t1 = t
    }
    if (t0 > near) near = t0
    if (t1 < end) end = t1
    if (near > end) return Infinity
  }
  return near
}

export class Ground {
  readonly boxes: Box[]
  readonly level: Level
  private readonly cells = new Map<number, number[]>()
  private readonly seen: Uint32Array
  private stamp = 0
  private readonly tallest: number

  constructor(level: Level) {
    this.level = level
    this.boxes = level.solids.filter(blocks).map(toBox)
    this.seen = new Uint32Array(this.boxes.length)
    let tallest = 0
    this.boxes.forEach((b, i) => {
      tallest = Math.max(tallest, b.y + b.hy)
      const ex = Math.abs(b.cos) * b.hx + Math.abs(b.sin) * b.hz
      const ez = Math.abs(b.sin) * b.hx + Math.abs(b.cos) * b.hz
      for (let j = Math.floor((b.z - ez) / CELL); j <= Math.floor((b.z + ez) / CELL); j++)
        for (let k = Math.floor((b.x - ex) / CELL); k <= Math.floor((b.x + ex) / CELL); k++) {
          const key = (k + 2048) * 4096 + (j + 2048)
          const list = this.cells.get(key)
          if (list) list.push(i)
          else this.cells.set(key, [i])
        }
    })
    this.tallest = tallest
  }

  private at(x: number, z: number): number[] | undefined {
    return this.cells.get((Math.floor(x / CELL) + 2048) * 4096 + (Math.floor(z / CELL) + 2048))
  }

  floor(x: number, y: number, z: number): number {
    let best = Math.min(0, y)
    const list = this.at(x, z)
    if (!list) return best
    for (const i of list) {
      const b = this.boxes[i]
      const top = b.y + b.hy
      if (top > best && top <= y + 0.08 && inside(b, x, z)) best = top
    }
    return best
  }

  ceiling(x: number, y: number, z: number): number {
    let best = Infinity
    const list = this.at(x, z)
    if (!list) return best
    for (const i of list) {
      const b = this.boxes[i]
      const low = b.y - b.hy
      if (low < best && low >= y && inside(b, x, z)) best = low
    }
    return best
  }

  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
    let reach = far
    if (dy > 1e-4) reach = Math.min(reach, Math.max(0, (this.tallest - oy) / dy))
    if (reach <= 0) return Infinity
    this.stamp = (this.stamp + 1) >>> 0 || 1
    const flat = Math.hypot(dx, dz)
    const steps = Math.max(1, Math.ceil((reach * flat) / (CELL * 0.5)))
    let best = Infinity
    let last = -1
    for (let s = 0; s <= steps; s++) {
      const t = (reach * s) / steps
      if (t - CELL * 1.5 > best) break
      const key = (Math.floor((ox + dx * t) / CELL) + 2048) * 4096 + (Math.floor((oz + dz * t) / CELL) + 2048)
      if (key === last) continue
      last = key
      const list = this.cells.get(key)
      if (!list) continue
      for (const i of list) {
        if (this.seen[i] === this.stamp) continue
        this.seen[i] = this.stamp
        const hit = rayBox(this.boxes[i], ox, oy, oz, dx, dy, dz, Math.min(reach, best))
        if (hit < best) best = hit
      }
    }
    return best
  }

  room(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    let best = -1
    const px = x - nx * 0.02
    const py = y - ny * 0.02
    const pz = z - nz * 0.02
    for (const i of this.at(px, pz) ?? NONE) {
      const b = this.boxes[i]
      if (!inside(b, px, pz) || Math.abs(py - b.y) > b.hy) continue
      const dx = x - b.x
      const dz = z - b.z
      const lx = b.hx - Math.abs(dx * b.cos - dz * b.sin)
      const lz = b.hz - Math.abs(dx * b.sin + dz * b.cos)
      const ly = b.hy - Math.abs(y - b.y)
      const ax = Math.abs(nx * b.cos - nz * b.sin)
      const az = Math.abs(nx * b.sin + nz * b.cos)
      const ay = Math.abs(ny)
      const free = ay > 0.7 ? Math.min(lx, lz) : ax > az ? Math.min(ly, lz) : Math.min(lx, ly)
      best = Math.max(best, free, 0)
    }
    if (best < 0 && ny > 0.7 && Math.abs(y) < 0.05) return Infinity
    return best
  }

  indoors(x: number, y: number, z: number): boolean {
    for (const r of this.level.rooms)
      if (x > r.min[0] && x < r.max[0] && y > r.min[1] - 0.1 && y < r.max[1] && z > r.min[2] && z < r.max[2])
        return true
    return false
  }

  drips(limit: number): Drip[] {
    const found: Drip[] = []
    for (const b of this.boxes) {
      const low = b.y - b.hy
      if (low < 1.6 || Math.min(b.hx, b.hz) < 0.4) continue
      for (let side = 0; side < 4; side++) {
        const alongX = side < 2
        const sign = side % 2 ? 1 : -1
        const len = alongX ? b.hx : b.hz
        const out = (alongX ? b.hz : b.hx) + 0.06
        const n = Math.max(1, Math.floor((len * 2) / 0.45))
        for (let i = 0; i < n; i++) {
          const u = -len + ((i + 0.5) / n) * len * 2
          const lx = alongX ? u : sign * out
          const lz = alongX ? sign * out : u
          const x = b.x + lx * b.cos + lz * b.sin
          const z = b.z - lx * b.sin + lz * b.cos
          if (this.ceiling(x, low - 0.2, z) < Infinity) continue
          if (this.indoors(x, low - 0.3, z)) continue
          const floor = this.floor(x, low - 0.2, z)
          if (low - floor < 1.2) continue
          found.push({ x, y: low, z, floor })
        }
      }
    }
    if (found.length <= limit) return found
    const kept: Drip[] = []
    for (let i = 0; i < limit; i++) kept.push(found[Math.floor((i * found.length) / limit)])
    return kept
  }
}

export function buildCover(level: Level, toSun: readonly [number, number, number], size = 512): Cover {
  const half = level.half + 12
  const cell = (half * 2) / size
  const n = size * size
  const top = new Float32Array(n)
  const shade = new Float32Array(n)
  const under = new Float32Array(n)
  const wet = new Float32Array(n)
  const index = (v: number): number => Math.min(size - 1, Math.max(0, Math.floor((v + half) / cell)))
  const centre = (i: number): number => -half + (i + 0.5) * cell

  for (const s of level.solids) {
    if (!blocks(s)) continue
    const b = toBox(s)
    const h = b.y + b.hy
    if (h <= 0) continue
    const pad = Math.min(b.hx, b.hz) < cell ? cell * 0.5 : 0
    for (let j = index(b.z - b.reach); j <= index(b.z + b.reach); j++)
      for (let i = index(b.x - b.reach); i <= index(b.x + b.reach); i++) {
        const k = j * size + i
        if (h > top[k] && inside(b, centre(i), centre(j), pad)) top[k] = h
      }
  }
  for (const r of level.rooms)
    for (let j = index(r.min[2]); j <= index(r.max[2]); j++)
      for (let i = index(r.min[0]); i <= index(r.max[0]); i++) {
        const x = centre(i)
        const z = centre(j)
        if (x < r.min[0] || x > r.max[0] || z < r.min[2] || z > r.max[2]) continue
        const k = j * size + i
        top[k] = Math.max(top[k], r.max[1])
        under[k] = 1
      }
  for (const p of level.puddles)
    for (let j = index(p.z - p.rz); j <= index(p.z + p.rz); j++)
      for (let i = index(p.x - p.rx); i <= index(p.x + p.rx); i++) {
        const d = Math.hypot((centre(i) - p.x) / p.rx, (centre(j) - p.z) / p.rz)
        if (d < 1) wet[j * size + i] = Math.max(wet[j * size + i], Math.min(1, (1 - d) * 4))
      }

  const flat = Math.hypot(toSun[0], toSun[2])
  shade.set(top)
  if (flat > 1e-3 && toSun[1] > 0.01) {
    const alongX = Math.abs(toSun[0]) >= Math.abs(toSun[2])
    const major = alongX ? toSun[0] : toSun[2]
    const minor = alongX ? toSun[2] : toSun[0]
    const step = major > 0 ? -1 : 1
    const drift = (minor / Math.abs(major)) * 1
    const drop = (toSun[1] / Math.abs(major)) * cell
    for (let a = 1; a < size; a++) {
      const m = step < 0 ? size - 1 - a : a
      const from = m - step
      for (let q = 0; q < size; q++) {
        const src = Math.min(size - 1, Math.max(0, q + drift))
        const s0 = Math.floor(src)
        const s1 = Math.min(size - 1, s0 + 1)
        const f = src - s0
        const k0 = alongX ? s0 * size + from : from * size + s0
        const k1 = alongX ? s1 * size + from : from * size + s1
        const k = alongX ? q * size + m : m * size + q
        shade[k] = Math.max(top[k], shade[k0] * (1 - f) + shade[k1] * f - drop)
      }
    }
  }
  return { size, half, cell, top, shade, under, wet }
}

export function coverAt(c: Cover, field: Float32Array, x: number, z: number): number {
  const i = Math.floor((x + c.half) / c.cell)
  const j = Math.floor((z + c.half) / c.cell)
  if (i < 0 || j < 0 || i >= c.size || j >= c.size) return 0
  return field[j * c.size + i]
}
