import type { Vec3 } from '../../sim/level.ts'

export const CORE: Vec3 = [-90, 0, -1100]

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function value(x: number, y: number, s = 0): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  const p = hash(i, j, s) + (hash(i + 1, j, s) - hash(i, j, s)) * a
  const q = hash(i, j + 1, s) + (hash(i + 1, j + 1, s) - hash(i, j + 1, s)) * a
  return p + (q - p) * b
}

export function rough(x: number, y: number, octaves = 5): number {
  let s = 0
  let a = 0.5
  let t = 0
  for (let o = 0; o < octaves; o++) {
    s += value(x, y) * a
    t += a
    x = x * 2.07 + 13.1
    y = y * 2.07 + 7.7
    a *= 0.5
  }
  return s / t
}

const ease = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function height(x: number, z: number): number {
  const edge = Math.max(Math.abs(x), Math.abs(z))
  if (edge <= 80) return 0
  const r = Math.hypot(x, z)
  const near = ease(80, 160, edge)
  const road = ease(8, 40, Math.abs(x))
  let h = (rough(x / 60, z / 60, 3) - 0.35) * 9 * near * (0.25 + 0.75 * road)
  h = Math.max(h, -0.5) + near * 1.5 * road
  const toCore = Math.hypot(x - CORE[0], z - CORE[2])
  const bearing = Math.atan2(CORE[0], -CORE[2])
  let off = Math.atan2(x, -z) - bearing
  off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
  const open = ease(0.16, 0.42, off) * ease(260, 520, toCore)
  const warp = rough(x / 400 + 3, z / 400, 3) * 1.6
  const m = rough(x / 520 + warp, z / 520 - warp, 5)
  const rise = ease(230, 520, r)
  const jag = (rough(x / 70, z / 70, 4) - 0.5) * 0.05
  const q = m + jag
  const mesa = ease(0.43, 0.5, q) * 22 + ease(0.5, 0.515, q) * 55 + ease(0.515, 0.56, q) * 12 + ease(0.6, 0.612, q) * 50
  const gully = Math.abs(rough(x / 45 + 9, z / 45, 3) - 0.5) * 2
  const steps = mesa * (0.95 + 0.1 * gully) + (rough(x / 25, z / 25, 2) - 0.5) * 6 * ease(0, 30, mesa)
  const ridge = 1 - Math.abs(rough(x / 350, z / 350, 5) - 0.5) * 2
  const rim = ease(1100, 1900, r) * (80 + 220 * ridge * ridge)
  return h + (steps * rise + rim * (0.35 + 0.65 * open)) * open + rim * 0.25 * (1 - open) * ease(300, 700, toCore)
}
