import type { Level, Pane, Solid, Surface, Vec3 } from './level.ts'

export const RADIUS = 0.35
export const STEP_UP = 0.42
export const BRUSH = 0.06
const CELL = 4

export interface Box {
  x: number
  y: number
  z: number
  hx: number
  hy: number
  hz: number
  cos: number
  sin: number
  top: number
  bottom: number
  reach: number
  surface: Surface
  move: boolean
  shoot: boolean
  seen: number
}

export interface Hit {
  t: number
  normal: Vec3
  surface: Surface
}

export interface Field {
  boxes: Box[]
  cells: Box[][]
  n: number
  half: number
  stamp: number
  level: Level
}

export function toBox(s: Solid): Box {
  const cos = Math.cos(s.yaw)
  const sin = Math.sin(s.yaw)
  return {
    x: s.c[0],
    y: s.c[1],
    z: s.c[2],
    hx: s.h[0],
    hy: s.h[1],
    hz: s.h[2],
    cos,
    sin,
    top: s.c[1] + s.h[1],
    bottom: s.c[1] - s.h[1],
    reach: Math.hypot(s.h[0], s.h[2]),
    surface: s.surface,
    move: s.only !== 'shoot',
    shoot: s.only !== 'move',
    seen: 0,
  }
}

const cellOf = (f: Field, v: number): number => Math.max(0, Math.min(f.n - 1, Math.floor((v + f.half) / CELL)))

export function createField(level: Level): Field {
  const half = level.half + 20
  const n = Math.ceil((half * 2) / CELL)
  const f: Field = { boxes: [], cells: Array.from({ length: n * n }, () => []), n, half, stamp: 0, level }
  for (const s of level.solids) {
    const b = toBox(s)
    f.boxes.push(b)
    const ex = Math.abs(b.cos) * b.hx + Math.abs(b.sin) * b.hz
    const ez = Math.abs(b.sin) * b.hx + Math.abs(b.cos) * b.hz
    for (let i = cellOf(f, b.x - ex); i <= cellOf(f, b.x + ex); i++)
      for (let j = cellOf(f, b.z - ez); j <= cellOf(f, b.z + ez); j++) f.cells[j * n + i].push(b)
  }
  return f
}

const lx = (b: Box, x: number, z: number): number => (x - b.x) * b.cos - (z - b.z) * b.sin
const lz = (b: Box, x: number, z: number): number => (x - b.x) * b.sin + (z - b.z) * b.cos

export function near(f: Field, x: number, z: number, r: number, out: Box[]): Box[] {
  out.length = 0
  f.stamp++
  const i1 = cellOf(f, x + r)
  const j1 = cellOf(f, z + r)
  for (let j = cellOf(f, z - r); j <= j1; j++)
    for (let i = cellOf(f, x - r); i <= i1; i++)
      for (const b of f.cells[j * f.n + i])
        if (b.seen !== f.stamp) {
          b.seen = f.stamp
          out.push(b)
        }
  return out
}

let hitAxis = 0
let hitSign = 0

function rayBox(b: Box, o: Vec3, d: Vec3, max: number): number {
  const ox = lx(b, o[0], o[2])
  const oz = lz(b, o[0], o[2])
  const oy = o[1] - b.y
  const dx = d[0] * b.cos - d[2] * b.sin
  const dz = d[0] * b.sin + d[2] * b.cos
  const dy = d[1]
  let t0 = 0
  let t1 = max
  let axis = -1
  let sign = 0
  for (let a = 0; a < 3; a++) {
    const p = a === 0 ? ox : a === 1 ? oy : oz
    const v = a === 0 ? dx : a === 1 ? dy : dz
    const h = a === 0 ? b.hx : a === 1 ? b.hy : b.hz
    if (Math.abs(v) < 1e-12) {
      if (p < -h || p > h) return -1
      continue
    }
    let n0 = (-h - p) / v
    let n1 = (h - p) / v
    let s = -1
    if (n0 > n1) {
      const k = n0
      n0 = n1
      n1 = k
      s = 1
    }
    if (n0 > t0) {
      t0 = n0
      axis = a
      sign = s
    }
    if (n1 < t1) t1 = n1
    if (t0 > t1) return -1
  }
  if (axis < 0) return -1
  hitAxis = axis
  hitSign = sign
  return t0
}

function normalOf(b: Box): Vec3 {
  if (hitAxis === 1) return [0, hitSign, 0]
  const nx = hitAxis === 0 ? hitSign : 0
  const nz = hitAxis === 2 ? hitSign : 0
  return [nx * b.cos + nz * b.sin, 0, -nx * b.sin + nz * b.cos]
}

function inPuddle(level: Level, x: number, z: number): boolean {
  for (const p of level.puddles) {
    const u = (x - p.x) / p.rx
    const v = (z - p.z) / p.rz
    if (u * u + v * v < 1) return true
  }
  return false
}

export function cast(f: Field, o: Vec3, d: Vec3, max: number, any = false): Hit | null {
  let best = max
  let found: Box | null = null
  let normal: Vec3 = [0, 1, 0]
  let ground = false
  if (d[1] < -1e-9 && o[1] >= 0) {
    const t = -o[1] / d[1]
    if (t < best) {
      best = t
      ground = true
    }
  }
  f.stamp++
  let i = Math.floor((o[0] + f.half) / CELL)
  let j = Math.floor((o[2] + f.half) / CELL)
  const si = d[0] > 0 ? 1 : -1
  const sj = d[2] > 0 ? 1 : -1
  const di = Math.abs(d[0]) > 1e-12 ? CELL / Math.abs(d[0]) : Infinity
  const dj = Math.abs(d[2]) > 1e-12 ? CELL / Math.abs(d[2]) : Infinity
  let ti = di === Infinity ? Infinity : ((i + (si > 0 ? 1 : 0)) * CELL - f.half - o[0]) / d[0]
  let tj = dj === Infinity ? Infinity : ((j + (sj > 0 ? 1 : 0)) * CELL - f.half - o[2]) / d[2]
  for (let guard = 0; guard < 400; guard++) {
    if (i >= 0 && j >= 0 && i < f.n && j < f.n) {
      for (const b of f.cells[j * f.n + i]) {
        if (b.seen === f.stamp || !b.shoot) continue
        b.seen = f.stamp
        const t = rayBox(b, o, d, best)
        if (t < 0) continue
        best = t
        found = b
        ground = false
        normal = normalOf(b)
        if (any) return { t, normal, surface: b.surface }
      }
    }
    const next = Math.min(ti, tj)
    if (next > best) break
    if (ti < tj) {
      i += si
      ti += di
    } else {
      j += sj
      tj += dj
    }
    if ((i < 0 && si < 0) || (j < 0 && sj < 0) || (i >= f.n && si > 0) || (j >= f.n && sj > 0)) break
  }
  if (ground) {
    const x = o[0] + d[0] * best
    const z = o[2] + d[2] * best
    return { t: best, normal: [0, 1, 0], surface: inPuddle(f.level, x, z) ? 'water' : 'dirt' }
  }
  return found ? { t: best, normal, surface: found.surface } : null
}

export function clear(f: Field, a: Vec3, b: Vec3): boolean {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  const l = Math.hypot(dx, dy, dz)
  if (l < 1e-6) return true
  return cast(f, a, [dx / l, dy / l, dz / l], l, true) === null
}

export function rayPane(p: Pane, o: Vec3, d: Vec3, max: number): number {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const dn = d[0] * s + d[2] * c
  if (Math.abs(dn) < 1e-9) return -1
  const rx = o[0] - p.c[0]
  const rz = o[2] - p.c[2]
  const t = -(rx * s + rz * c) / dn
  if (t < 0 || t > max) return -1
  const u = (rx + d[0] * t) * c - (rz + d[2] * t) * s
  const v = o[1] + d[1] * t - p.c[1]
  return Math.abs(u) <= p.w / 2 && Math.abs(v) <= p.h / 2 ? t : -1
}

export function rayCylinder(at: Vec3, r: number, h: number, o: Vec3, d: Vec3, max: number): number {
  const ox = o[0] - at[0]
  const oz = o[2] - at[2]
  const a = d[0] * d[0] + d[2] * d[2]
  let best = -1
  if (a > 1e-12) {
    const b = ox * d[0] + oz * d[2]
    const q = b * b - a * (ox * ox + oz * oz - r * r)
    if (q >= 0) {
      const t = (-b - Math.sqrt(q)) / a
      const y = o[1] + d[1] * t - at[1]
      if (t >= 0 && t <= max && y >= 0 && y <= h) best = t
    }
  }
  if (d[1] < -1e-9) {
    const t = (at[1] + h - o[1]) / d[1]
    if (t >= 0 && t <= max && (best < 0 || t < best) && Math.hypot(ox + d[0] * t, oz + d[2] * t) <= r) best = t
  }
  return best
}

const scratch: Box[] = []

export function gap(b: Box, x: number, z: number): number {
  const qx = Math.max(Math.abs(lx(b, x, z)) - b.hx, 0)
  const qz = Math.max(Math.abs(lz(b, x, z)) - b.hz, 0)
  return Math.hypot(qx, qz)
}

export function floorAt(f: Field, x: number, z: number, y: number, r = RADIUS * 0.6): number {
  let top = 0
  for (const b of near(f, x, z, r, scratch)) {
    if (!b.move || b.top > y + STEP_UP || b.top <= top) continue
    if (gap(b, x, z) < r) top = b.top
  }
  return top
}

export function floorSurface(f: Field, x: number, y: number, z: number): Surface {
  for (const b of near(f, x, z, 0.2, scratch))
    if (b.move && Math.abs(b.top - y) < 0.05 && gap(b, x, z) < 0.2) return b.surface
  return inPuddle(f.level, x, z) ? 'water' : 'dirt'
}

export function blocked(f: Field, x: number, y: number, z: number, r: number, height: number): boolean {
  for (const b of near(f, x, z, r, scratch)) {
    if (!b.move || b.top <= y + STEP_UP || b.bottom >= y + height) continue
    if (gap(b, x, z) < r) return true
  }
  return false
}

export function ceilingAt(f: Field, x: number, y: number, z: number): number {
  let low = Infinity
  for (const b of near(f, x, z, RADIUS, scratch)) {
    if (!b.move || b.bottom < y + 1 || b.bottom >= low) continue
    if (gap(b, x, z) < RADIUS * 0.7) low = b.bottom
  }
  return low
}

export function push(f: Field, p: Vec3, r: number, height: number): void {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const b of near(f, p[0], p[2], r, scratch)) {
      if (!b.move || b.top <= p[1] + STEP_UP || b.bottom >= p[1] + height - BRUSH) continue
      const x = lx(b, p[0], p[2])
      const z = lz(b, p[0], p[2])
      const cx = Math.max(-b.hx, Math.min(b.hx, x))
      const cz = Math.max(-b.hz, Math.min(b.hz, z))
      let nx = x - cx
      let nz = z - cz
      const d = Math.hypot(nx, nz)
      if (d >= r) continue
      let depth = r - d
      if (d > 1e-6) {
        nx /= d
        nz /= d
      } else {
        const px = b.hx - Math.abs(x)
        const pz = b.hz - Math.abs(z)
        if (px < pz) {
          nx = Math.sign(x) || 1
          nz = 0
          depth = px + r
        } else {
          nx = 0
          nz = Math.sign(z) || 1
          depth = pz + r
        }
      }
      p[0] += (nx * b.cos + nz * b.sin) * depth
      p[2] += (-nx * b.sin + nz * b.cos) * depth
      moved = true
    }
    if (!moved) break
  }
  const edge = f.level.half - r
  p[0] = Math.max(-edge, Math.min(edge, p[0]))
  p[2] = Math.max(-edge, Math.min(edge, p[2]))
}

export function indoors(level: Level, p: Vec3): boolean {
  for (const r of level.rooms)
    if (
      p[0] > r.min[0] &&
      p[0] < r.max[0] &&
      p[2] > r.min[2] &&
      p[2] < r.max[2] &&
      p[1] > r.min[1] - 0.5 &&
      p[1] < r.max[1]
    )
      return true
  return false
}
