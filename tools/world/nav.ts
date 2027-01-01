import type { Level, Solid, Vec3 } from '../../src/sim/level.ts'

export const BODY = { r: 0.35, h: 1.8, step: 0.42 }

export function blockers(level: Level): Solid[] {
  const extra: Solid[] = level.hazards.map((h) => ({
    c: [h.at[0], h.at[1] + h.h / 2, h.at[2]],
    h: [h.r, h.h / 2, h.r],
    yaw: 0,
    surface: 'metal',
  }))
  return [...level.solids.filter((s) => s.only !== 'shoot'), ...extra]
}

export function gapTo(s: Solid, x: number, z: number): number {
  const c = Math.cos(s.yaw)
  const n = Math.sin(s.yaw)
  const dx = x - s.c[0]
  const dz = z - s.c[2]
  const lx = Math.abs(dx * c - dz * n) - s.h[0]
  const lz = Math.abs(dx * n + dz * c) - s.h[2]
  return Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, lz), 0)
}

export class Index {
  cells = new Map<number, Solid[]>()
  size = 4
  constructor(solids: Solid[]) {
    for (const s of solids) {
      const r = Math.hypot(s.h[0], s.h[2]) + 0.5
      for (let i = Math.floor((s.c[0] - r) / this.size); i <= Math.floor((s.c[0] + r) / this.size); i++)
        for (let j = Math.floor((s.c[2] - r) / this.size); j <= Math.floor((s.c[2] + r) / this.size); j++) {
          const k = i * 1000 + j
          const list = this.cells.get(k)
          if (list) list.push(s)
          else this.cells.set(k, [s])
        }
    }
  }
  near(x: number, z: number): Solid[] {
    return this.cells.get(Math.floor(x / this.size) * 1000 + Math.floor(z / this.size)) ?? []
  }
  free(x: number, y: number, z: number, r = BODY.r): boolean {
    for (const s of this.near(x, z)) {
      if (s.c[1] + s.h[1] <= y + BODY.step || s.c[1] - s.h[1] >= y + BODY.h) continue
      if (gapTo(s, x, z) < r) return false
    }
    return true
  }
  floors(x: number, z: number): number[] {
    const out = [0]
    for (const s of this.near(x, z)) {
      const top = s.c[1] + s.h[1]
      if (top > 0.05 && top < 12 && gapTo(s, x, z) <= 0) out.push(top)
    }
    return out.sort((a, b) => a - b)
  }
  floorAt(x: number, y: number, z: number): number | null {
    let best: number | null = null
    for (const f of this.floors(x, z)) if (Math.abs(f - y) < 0.3 && (best === null || f > best)) best = f
    return best
  }
}

export interface Nav {
  reached(p: Vec3): boolean
  nearest(p: Vec3, limit: number, r?: number): Vec3 | null
  count: number
  index: Index
}

export function navigate(level: Level, from: Vec3, cell = 0.25): Nav {
  const index = new Index(blockers(level))
  const n = Math.round((level.half * 2) / cell)
  const at = (i: number): number => -level.half + (i + 0.5) * cell
  const key = (i: number, j: number): number => i * n + j
  const seen = new Map<number, number[]>()
  const column = (i: number, j: number): number[] | undefined =>
    i < 0 || j < 0 || i >= n || j >= n ? undefined : seen.get(key(i, j))
  const queue: number[] = []
  const visit = (i: number, j: number, y: number): void => {
    const k = key(i, j)
    const list = seen.get(k)
    if (list) list.push(y)
    else seen.set(k, [y])
    queue.push(i, j, y)
  }
  const ci = (v: number): number => Math.floor((v + level.half) / cell)
  visit(ci(from[0]), ci(from[2]), from[1])
  const r = 0.3
  for (let q = 0; q < queue.length; q += 3) {
    const i = queue[q]
    const j = queue[q + 1]
    const y = queue[q + 2]
    for (let d = 0; d < 4; d++) {
      const a = i + (d === 0 ? 1 : d === 1 ? -1 : 0)
      const b = j + (d === 2 ? 1 : d === 3 ? -1 : 0)
      if (a < 0 || b < 0 || a >= n || b >= n) continue
      const x = at(a)
      const z = at(b)
      const list = seen.get(key(a, b))
      if (list && list.some((f) => Math.abs(f - y) < 0.01)) continue
      let next = -1
      for (const f of index.floors(x, z)) if (f <= y + BODY.step && f > next) next = f
      if (next < 0 || y - next > BODY.step) continue
      if (list && list.some((f) => Math.abs(f - next) < 0.01)) continue
      if (!index.free(x, next, z, r)) continue
      visit(a, b, next)
    }
  }
  const reached = (p: Vec3): boolean => {
    const i = ci(p[0])
    const j = ci(p[2])
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) if (column(i + a, j + b)?.some((f) => Math.abs(f - p[1]) < 0.3)) return true
    return false
  }
  return {
    reached,
    index,
    count: queue.length / 3,
    nearest(p, limit, rad = BODY.r + 0.05) {
      if (reached(p) && index.free(p[0], p[1], p[2], rad) && index.floorAt(p[0], p[1], p[2]) !== null) return p
      const m = Math.ceil(limit / cell)
      let best: Vec3 | null = null
      let score = Infinity
      for (let a = -m; a <= m; a++)
        for (let b = -m; b <= m; b++) {
          const i = ci(p[0]) + a
          const j = ci(p[2]) + b
          for (const f of column(i, j) ?? []) {
            if (Math.abs(f - p[1]) > 0.3) continue
            const dist = Math.hypot(a, b) * cell
            if (dist < score && dist <= limit && index.free(at(i), f, at(j), rad)) {
              score = dist
              best = [at(i), f, at(j)]
            }
          }
        }
      return best
    },
  }
}

export function rayHit(s: Solid, o: Vec3, d: Vec3, max: number): boolean {
  const c = Math.cos(s.yaw)
  const n = Math.sin(s.yaw)
  const px = o[0] - s.c[0]
  const pz = o[2] - s.c[2]
  const lo = [px * c - pz * n, o[1] - s.c[1], px * n + pz * c]
  const ld = [d[0] * c - d[2] * n, d[1], d[0] * n + d[2] * c]
  let t0 = 0
  let t1 = max
  for (let k = 0; k < 3; k++) {
    if (Math.abs(ld[k]) < 1e-9) {
      if (Math.abs(lo[k]) > s.h[k]) return false
      continue
    }
    let a = (-s.h[k] - lo[k]) / ld[k]
    let b = (s.h[k] - lo[k]) / ld[k]
    if (a > b) [a, b] = [b, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, b)
    if (t0 > t1) return false
  }
  return true
}

export function sight(solids: Solid[], a: Vec3, b: Vec3): boolean {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l = Math.hypot(d[0], d[1], d[2])
  const u: Vec3 = [d[0] / l, d[1] / l, d[2] / l]
  return !solids.some((s) => s.only !== 'move' && rayHit(s, a, u, l))
}
