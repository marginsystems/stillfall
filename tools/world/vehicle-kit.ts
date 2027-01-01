import type { Layer, Look } from './looks.ts'
import { add, clamp, cross, dot, len, mad, mix, mul, noise, norm, smooth, sub } from './math.ts'
import type { Dice, V } from './math.ts'
import { axes } from './mesh.ts'
import type { Geo } from './mesh.ts'

export type P = [number, number]
export type Tone = (p: V, n: V) => V

export interface Finish {
  out?: V | ((p: V) => V)
  loop?: boolean
  tone?: Tone
  grain?: number
  turn?: boolean
  both?: boolean
  hard?: boolean
}

export const look = (layer: Layer, tint: V, surface: Look['surface'] = 'metal'): Look => ({ layer, tint, surface })
export const dyed = (l: Look, k: number | V): Look => ({
  ...l,
  tint: typeof k === 'number' ? mul(l.tint, k) : [l.tint[0] * k[0], l.tint[1] * k[1], l.tint[2] * k[2]],
})
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const steps = (n: number, a = 0, b = 1): number[] => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n))
export const SIDES = [-1, 1] as const

export function emit(g: Geo, l: Look, p: V, n: V, u: number, v: number, tone?: Tone): number {
  const b = g.target(l)
  const i = g.vert(b, l, p, n, u, v, -1, 0, 0)
  if (tone) {
    const t = tone(p, n)
    for (let k = 0; k < 3; k++) b.tint[i * 4 + k] *= t[k]
  }
  return i
}

const hint = (f: Finish, p: V): V => (typeof f.out === 'function' ? f.out(p) : (f.out ?? [0, 0, 0]))

export function skin(g: Geo, l: Look, rows: V[][], f: Finish = {}): void {
  const R = rows.length - 1
  const C = rows[0].length - 1
  const at = (i: number, j: number): V => rows[j][i]
  const cell: V[] = []
  let vote = 0
  for (let j = 0; j < R; j++)
    for (let i = 0; i < C; i++) {
      const n = cross(sub(at(i + 1, j + 1), at(i, j)), sub(at(i, j + 1), at(i + 1, j)))
      cell.push(n)
      if (f.out) vote += dot(n, hint(f, mix(at(i, j), at(i + 1, j + 1), 0.5)))
    }
  const sign = vote < 0 ? -1 : 1
  const face = (i: number, j: number): V => {
    if (j < 0 || j >= R) return [0, 0, 0]
    if (i < 0 || i >= C) {
      if (!f.loop) return [0, 0, 0]
      i = (i + C) % C
    }
    return cell[j * C + i]
  }
  const grain = f.grain ?? 1
  const us = [0]
  const vs = [0]
  const midR = R >> 1
  const midC = C >> 1
  for (let i = 0; i < C; i++) us.push(us[i] + len(sub(at(i + 1, midR), at(i, midR))) * grain)
  for (let j = 0; j < R; j++) vs.push(vs[j] + len(sub(at(midC, j + 1), at(midC, j))) * grain)
  const b = g.target(l)
  const put = (p: V, n: V, i: number, j: number): number =>
    f.turn ? emit(g, l, p, n, vs[j], us[i], f.tone) : emit(g, l, p, n, us[i], vs[j], f.tone)
  for (const s of f.both ? [sign, -sign] : [sign]) {
    const tri = (a: number, c: number, d: number, e: number): void => {
      if (s > 0) b.index.push(a, c, d, a, d, e)
      else b.index.push(a, d, c, a, e, d)
    }
    if (f.hard) {
      for (let j = 0; j < R; j++)
        for (let i = 0; i < C; i++) {
          const n = mul(norm(face(i, j)), s)
          tri(
            put(at(i, j), n, i, j),
            put(at(i + 1, j), n, i + 1, j),
            put(at(i + 1, j + 1), n, i + 1, j + 1),
            put(at(i, j + 1), n, i, j + 1),
          )
        }
      continue
    }
    const first = b.pos.length / 3
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= C; i++) {
        let n = add(add(face(i - 1, j - 1), face(i, j - 1)), add(face(i - 1, j), face(i, j)))
        if (len(n) < 1e-12) n = f.out ? mul(hint(f, at(i, j)), sign) : [0, 1, 0]
        put(at(i, j), mul(norm(n), s), i, j)
      }
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        const a = first + j * (C + 1) + i
        tri(a, a + 1, a + C + 2, a + C + 1)
      }
  }
}

export function sheet(
  g: Geo,
  l: Look,
  cols: number,
  rows: number,
  at: (u: number, v: number) => V,
  f: Finish = {},
): void {
  skin(
    g,
    l,
    steps(rows).map((v) => steps(cols).map((u) => at(u, v))),
    f,
  )
}

export function flat(g: Geo, l: Look, pts: V[], out: V, tone?: Tone, grain = 1): void {
  let n: V = [0, 0, 0]
  for (let i = 1; i < pts.length - 1; i++) n = add(n, cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0])))
  if (len(n) < 1e-12) return
  const flip = dot(n, out) < 0
  const m = mul(norm(n), flip ? -1 : 1)
  const [u, v] = axes(m)
  const b = g.target(l)
  const list = flip ? [...pts].reverse() : pts
  const first = b.pos.length / 3
  for (const p of list) emit(g, l, p, m, dot(p, u) * grain, dot(p, v) * grain, tone)
  for (let i = 1; i < list.length - 1; i++) b.index.push(first, first + i, first + i + 1)
}

export function basis(axis: V): [V, V, V] {
  const w = norm(axis)
  const ref: V = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const u = norm(cross(ref, w))
  return [u, cross(w, u), w]
}

export function spin(g: Geo, l: Look, c: V, axis: V, prof: P[], sides = 16, f: Finish = {}): void {
  const [u, v, w] = basis(axis)
  const rows = prof.map(([r, h]) =>
    steps(sides).map((t): V => {
      const a = t * Math.PI * 2
      return mad(mad(mad(c, w, h), u, Math.cos(a) * r), v, Math.sin(a) * r)
    }),
  )
  skin(g, l, rows, { ...f, loop: true, out: undefined })
}

export function turned(g: Geo, l: Look, c: V, axis: V, parts: P[][], sides = 16, f: Finish = {}): void {
  for (const p of parts) spin(g, l, c, axis, p, sides, f)
}

export function rod(g: Geo, l: Look, a: V, b: V, r: number, sides = 8, r1 = r, caps = true): void {
  g.cyl(l, a, b, r, r1, sides, caps)
}

export function disc(g: Geo, l: Look, c: V, axis: V, r: number, sides = 12, tone?: Tone, grain = 1): void {
  const [u, v, w] = basis(axis)
  const pts = steps(sides)
    .slice(1)
    .map((t) => mad(mad(c, u, Math.cos(t * Math.PI * 2) * r), v, Math.sin(t * Math.PI * 2) * r))
  flat(g, l, pts, w, tone, grain)
}

export function curve(pts: V[], n = 3, closed = false): V[] {
  const m = pts.length
  const get = (i: number): V => (closed ? pts[(i + m) % m] : pts[clamp(i, 0, m - 1)])
  const out: V[] = []
  const segs = closed ? m : m - 1
  for (let i = 0; i < segs; i++) {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)]
    for (let k = 0; k < n; k++) {
      const t = k / n
      const q = (e: number): number =>
        0.5 *
        (2 * b[e] +
          (c[e] - a[e]) * t +
          (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t +
          (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t)
      out.push([q(0), q(1), q(2)])
    }
  }
  out.push(closed ? pts[0] : pts[m - 1])
  return out
}

export function pipe(g: Geo, l: Look, path: V[], r: number | ((t: number) => number), sides = 6, f: Finish = {}): void {
  const n = path.length - 1
  const rad = typeof r === 'number' ? () => r : r
  let u: V | null = null
  const rows: V[][] = []
  for (let i = 0; i <= n; i++) {
    const w = norm(sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]))
    u = u ? norm(mad(u, w, -dot(u, w))) : basis(w)[0]
    const v = cross(w, u)
    const fu = u
    const rr = rad(i / n)
    rows.push(
      steps(sides).map((t) => {
        const a = t * Math.PI * 2
        return mad(mad(path[i], fu, Math.cos(a) * rr), v, Math.sin(a) * rr)
      }),
    )
  }
  skin(g, l, rows, { ...f, loop: true })
}

export function outline(w: number, h: number, r: number, n = 3): P[] {
  const k = Math.min(r, w / 2, h / 2)
  const out: P[] = []
  const cs: P[] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]
  cs.forEach(([sx, sy], q) => {
    for (let i = 0; i <= n; i++) {
      const a = ((q + i / n) * Math.PI) / 2
      out.push([sx * (w / 2 - k) + Math.cos(a) * k, sy * (h / 2 - k) + Math.sin(a) * k])
    }
  })
  return out
}

export const close = <T>(list: T[]): T[] => [...list, list[0]]

export function fillet(pts: P[], r: number, n = 3): P[] {
  const out: P[] = []
  const m = pts.length
  pts.forEach((p, i) => {
    const a = pts[(i + m - 1) % m]
    const b = pts[(i + 1) % m]
    const la = Math.hypot(a[0] - p[0], a[1] - p[1])
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1])
    const ka = Math.min(r, la * 0.45) / la
    const kb = Math.min(r, lb * 0.45) / lb
    const s: P = [p[0] + (a[0] - p[0]) * ka, p[1] + (a[1] - p[1]) * ka]
    const e: P = [p[0] + (b[0] - p[0]) * kb, p[1] + (b[1] - p[1]) * kb]
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const q = (d: number): number => (1 - t) * (1 - t) * s[d] + 2 * t * (1 - t) * p[d] + t * t * e[d]
      out.push([q(0), q(1)])
    }
  })
  return out
}

export function cushion(g: Geo, l: Look, c: V, size: V, r: number, n = 2, f: Finish = {}): void {
  const h = size.map((s) => s / 2)
  const k = Math.min(r, h[0] * 0.98, h[1] * 0.98, h[2] * 0.98)
  if (n === 0) return slab(g, l, sub(c, mul(size, 0.5)), add(c, mul(size, 0.5)), k)
  const ticks = (e: number): number[] => {
    const edge = steps(n).map((t) => k * Math.tan((t * Math.PI) / 4))
    const lo = [...edge].reverse().map((d) => -(e - k) - d)
    const hi = edge.map((d) => e - k + d)
    return [...lo, ...hi]
  }
  const b = g.target(l)
  const grain = f.grain ?? 1
  for (let a = 0; a < 3; a++)
    for (const s of SIDES) {
      const ia = (a + 1) % 3
      const ib = (a + 2) % 3
      const ta = ticks(h[ia])
      const tb = ticks(h[ib])
      const first = b.pos.length / 3
      for (const y of tb)
        for (const x of ta) {
          const q = [0, 0, 0]
          q[a] = s * h[a]
          q[ia] = x
          q[ib] = y
          const inner = q.map((v, e) => clamp(v, -(h[e] - k), h[e] - k))
          const nn = norm([q[0] - inner[0], q[1] - inner[1], q[2] - inner[2]])
          const p: V = [c[0] + inner[0] + nn[0] * k, c[1] + inner[1] + nn[1] * k, c[2] + inner[2] + nn[2] * k]
          const [u, v] = a === 0 ? [q[2], q[1]] : a === 1 ? [q[0], q[2]] : [q[0], q[1]]
          emit(g, l, p, nn, (f.turn ? v : u) * grain, (f.turn ? u : v) * grain, f.tone)
        }
      const W = ta.length
      for (let j = 0; j < tb.length - 1; j++)
        for (let i = 0; i < W - 1; i++) {
          const o = first + j * W + i
          if (s > 0) b.index.push(o, o + 1, o + W + 1, o, o + W + 1, o + W)
          else b.index.push(o, o + W + 1, o + 1, o, o + W, o + W + 1)
        }
    }
}

export function slab(g: Geo, l: Look, lo: V, hi: V, bevel = 0): void {
  const a: V = [Math.min(lo[0], hi[0]), Math.min(lo[1], hi[1]), Math.min(lo[2], hi[2])]
  const b: V = [Math.max(lo[0], hi[0]), Math.max(lo[1], hi[1]), Math.max(lo[2], hi[2])]
  if (bevel > 0) g.soft(l, a, b, bevel)
  else g.box(l, a, b)
}

export function sweep(g: Geo, l: Look, path: V[], prof: P[], up: V, f: Finish = {}, caps = true): void {
  const n = path.length - 1
  const rows = path.map((p, i) => {
    const w = norm(sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]))
    const x = norm(cross(up, w))
    const y = cross(w, x)
    return close(prof).map(([a, b]) => mad(mad(p, x, a), y, b))
  })
  let area = 0
  prof.forEach((p, i) => {
    const q = prof[(i + 1) % prof.length]
    area += p[0] * q[1] - q[0] * p[1]
  })
  const fixed = area < 0 ? rows.map((r) => [...r].reverse()) : rows
  skin(g, l, fixed, { ...f, loop: true })
  if (caps) {
    flat(g, l, fixed[0].slice(0, -1), sub(path[0], path[1]), f.tone)
    flat(g, l, fixed[n].slice(0, -1), sub(path[n], path[n - 1]), f.tone)
  }
}

export const TYRE = 0.56
export const TRACK = 1.0
export const AXLES = [-2.8, 1.2, 2.48]
export const NOSE = -3.56
export const CAB = { front: -2.38, back: -1.08, half: 1.06, floor: 1.02, belt: 1.9, roof: 2.56 }
export const BED = { front: -0.6, back: 3.58, half: 1.22, floor: 1.3, top: 1.84 }

export interface Rig {
  g: Geo
  paint: Look
  trim: Look
  iron: Look
  rubber: Look
  bright: Look
  glass: Look
  rust: Look
  wear: Tone
  dice: Dice
  seed: number
}

export function rig(g: Geo, paint: Look, dice: Dice): Rig {
  const seed = dice.range(0, 80)
  const dust: V = [0.46 / paint.tint[0], 0.33 / paint.tint[1], 0.23 / paint.tint[2]]
  const wear: Tone = (p, n) => {
    const a = noise(p[2] * 2.3 + p[0] * 1.7 + seed, p[1] * 2.6 + p[0])
    const low = 1 - smooth(0.75, 1.75, p[1] + (a - 0.5) * 0.5)
    const top = smooth(0.6, 1, n[1]) * 0.12
    const k = clamp(low * 0.55 + top + (a - 0.5) * 0.25, 0, 0.7)
    const ao = (0.55 + 0.45 * smooth(-0.9, 0.1, n[1])) * (0.92 + 0.16 * a)
    return mul(mix([1, 1, 1], dust, k), ao)
  }
  return {
    g,
    paint,
    trim: dyed(paint, 0.72),
    iron: look('paint', [0.075, 0.072, 0.07]),
    rubber: look('tar', [0.26, 0.26, 0.26], 'cloth'),
    bright: look('paint', [0.95, 0.95, 0.92]),
    glass: look('paint', [0.05, 0.065, 0.075], 'glass'),
    rust: look('rust', [0.75, 0.68, 0.62]),
    wear,
    dice,
    seed,
  }
}
