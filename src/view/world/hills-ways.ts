import type { Field } from './hills-field.ts'
import { add, mix, norm, sub } from '../../sim/vec.ts'
import { KIND } from './hills-kit.ts'
import type { Kit, Paint, V } from './hills-kit.ts'
import { onHill } from './hills-land.ts'
import type { Hill, Spot } from './hills-land.ts'
import { LAMP, P, lamp } from './hills-parts.ts'
import type { Site } from './hills-parts.ts'

export interface Way {
  pts: V[]
  len: number[]
  total: number
}

export function way(pts: V[]): Way {
  const len = [0]
  for (let i = 1; i < pts.length; i++) {
    const d = sub(pts[i], pts[i - 1])
    len.push(len[i - 1] + Math.hypot(d[0], d[1], d[2]))
  }
  return { pts, len, total: len[len.length - 1] }
}

export function along(w: Way, t: number): { p: V; d: V } {
  const s = Math.min(w.total - 0.01, Math.max(0, t))
  let lo = 0
  let hi = w.len.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (w.len[m] <= s) lo = m
    else hi = m
  }
  const f = (s - w.len[lo]) / (w.len[hi] - w.len[lo] || 1)
  const d = sub(w.pts[hi], w.pts[lo])
  return { p: add(w.pts[lo], d, f), d: norm(d) }
}

function smooth(ctrl: Spot[], step = 5, bend = 14): Spot[] {
  let pts: Spot[] = [ctrl[0]]
  for (let i = 1; i < ctrl.length; i++) {
    const [a, b] = [ctrl[i - 1], ctrl[i]]
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / bend))
    for (let j = 1; j <= n; j++) pts.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)])
  }
  for (let it = 0; it < 3; it++) {
    const next: Spot[] = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]]
      next.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)])
    }
    next.push(pts[pts.length - 1])
    pts = next
  }
  const w = way(pts.map(([x, z]): V => [x, 0, z]))
  const n = Math.max(2, Math.ceil(w.total / step))
  const out: Spot[] = []
  for (let i = 0; i <= n; i++) {
    const { p } = along(w, (i / n) * w.total)
    out.push([p[0], p[2]])
  }
  return out
}

export function switchback(h: Hill, from: number, to: number, legs: number, width: number, lead: Spot[] = []): Spot[] {
  const ctrl: Spot[] = [...lead]
  const gap = (to - from) / legs
  for (let i = 0; i <= legs; i++) {
    const u = i / legs
    const out = from + gap * i
    const dir = i % 2 ? 1 : -1
    const side = dir * width * mix(1, 0.6, u) * (0.9 + 0.2 * ((i * 0.618) % 1))
    ctrl.push(
      onHill(h, side - dir * 14, out - gap * 0.22),
      onHill(h, side, out),
      onHill(h, side - dir * 14, out + gap * 0.22),
    )
  }
  ctrl.push(onHill(h, 0, to + 14))
  return ctrl
}

const GRAVEL: Paint = { c: [0.33, 0.26, 0.19], kind: KIND.road }
const KERB: Paint = { c: [0.22, 0.17, 0.13], kind: KIND.road }
const CUT: Paint = { c: [0.16, 0.115, 0.08], kind: KIND.road }

export function road(s: Site, f: Field, ctrl: Spot[], width = 9, lamps = 0): Way {
  const k = s.k
  const line = smooth(ctrl, 4)
  const pts: V[] = line.map(([x, z]) => [x, f.at(x, z) + 0.7, z])
  k.place(0, 0, 0)
  const hw = width * 0.4
  let prev = -1
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const d = norm([b[0] - a[0], 0, b[2] - a[2]])
    const nx = -d[2]
    const nz = d[0]
    const [x, y, z] = pts[i]
    if (i % 4 === 0) k.vis = Math.max(0.3, f.sun(x, y + 5, z))
    const edge = (o: number, dy: number): V => {
      const ex = x + nx * o
      const ez = z + nz * o
      return [ex, Math.max(f.at(ex, ez), y - 0.7 - Math.abs(o) * 0.6) + dy, ez]
    }
    const L = edge(-hw, 0.9)
    const R = edge(hw, 0.9)
    const up = norm([(f.at(x - 6, z) - f.at(x + 6, z)) * 0.6, 12, (f.at(x, z - 6) - f.at(x, z + 6)) * 0.6])
    const i0 = k.vert(edge(-hw - 1.5, -3), norm([-nx, 1, -nz]), KERB, 0.85)
    k.vert(L, norm([-nx, 1, -nz]), KERB, 1)
    k.vert(L, up, GRAVEL, 1)
    k.vert(R, up, GRAVEL, 1)
    k.vert(R, norm([nx, 1, nz]), KERB, 1)
    k.vert(edge(hw + 1.5, -3), norm([nx, 1, nz]), KERB, 0.85)
    const outer = (o: number): V => {
      const ex = x + nx * o
      const ez = z + nz * o
      return [ex, f.at(ex, ez) + 0.3, ez]
    }
    k.vert(outer(-hw - 2), up, CUT, 0.9)
    k.vert(outer(-hw), up, CUT, 0.9)
    k.vert(outer(hw), up, CUT, 0.9)
    k.vert(outer(hw + 2), up, CUT, 0.9)
    if (prev >= 0)
      for (const j of [0, 2, 4, 6, 8]) k.idx.push(prev + j, i0 + j, prev + j + 1, prev + j + 1, i0 + j, i0 + j + 1)
    prev = i0
  }
  const w = way(pts)
  for (let i = 0; i < lamps; i++) {
    const { p, d } = along(w, ((i + 0.5) / lamps) * w.total)
    const x = p[0] - d[2] * (hw + 1.5)
    const z = p[2] + d[0] * (hw + 1.5)
    k.vis = f.sun(x, p[1] + 8, z)
    lamp(s, [x, f.at(x, z), z])
  }
  return w
}

export function viaduct(s: Site, f: Field, from: Spot, to: Spot, deck: number): Way {
  const reach = (sign: number): Spot => {
    const c: Spot = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
    const l = Math.hypot(to[0] - from[0], to[1] - from[1])
    const ux = ((to[0] - from[0]) / l) * sign
    const uz = ((to[1] - from[1]) / l) * sign
    let t = 20
    while (t < 160 && f.at(c[0] + ux * t, c[1] + uz * t) < deck + 1) t += 4
    return [c[0] + ux * (t + 8), c[1] + uz * (t + 8)]
  }
  const a = reach(-1)
  const b = reach(1)
  const k = s.k
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const len = Math.hypot(dx, dz)
  const yaw = Math.atan2(-dz, dx)
  const mx = (a[0] + b[0]) / 2
  const mz = (a[1] + b[1]) / 2
  k.place(a[0], deck, a[1], yaw, 1, Math.max(0.6, f.sun(mx, deck, mz)), 10)
  k.floor = deck - 40
  k.tall = 40
  const n = Math.max(3, Math.round(len / 24))
  const span = len / n
  const hw = 6
  const stone: Paint = { c: [0.5, 0.45, 0.38] }
  k.box(stone, 0, -3.5, -hw, len, 0, hw, GRAVEL)
  for (const sz of [-1, 1]) k.box(P.pale, 0, 0, sz * hw - 0.4, len, 1.4, sz * hw + 0.4)
  const ground = (t: number): number => f.at(a[0] + (dx * t) / len, a[1] + (dz * t) / len) - deck
  const pier = 2.8
  for (let i = 0; i <= n; i++) {
    const t = i * span
    const g = ground(t) - 6
    k.box(stone, t - pier, g, -hw + 0.5, t + pier, -3, hw - 0.5)
    if (i === n) break
    const r = span / 2 - pier
    const spring = -4.5 - r
    const seg = 8
    for (let j = 0; j < seg; j++) {
      const a0 = Math.PI * (1 - j / seg)
      const a1 = Math.PI * (1 - (j + 1) / seg)
      const c = t + span / 2
      const x0 = c + Math.cos(a0) * r
      const y0 = spring + Math.sin(a0) * r
      const x1 = c + Math.cos(a1) * r
      const y1 = spring + Math.sin(a1) * r
      for (const sz of [-hw + 0.5, hw - 0.5]) k.quad(stone, [x0, y0, sz], [x1, y1, sz], [x1, -3, sz], [x0, -3, sz])
      k.quad(P.concrete, [x0, y0, -hw + 0.5], [x1, y1, -hw + 0.5], [x1, y1, hw - 0.5], [x0, y0, hw - 0.5])
    }
  }
  for (let i = 1; i < n; i += 2) {
    k.post(P.steel, i * span, 0, hw, 7, 0.3, 0.25, 4, false)
    s.glow.add(k.world([i * span, 7.5, hw]), LAMP, 3.5)
  }
  return way([
    [a[0], deck, a[1]],
    [b[0], deck, b[1]],
  ])
}

export function cable(k: Kit, a: V, b: V, sag: number, r: number): V[] {
  const pts: V[] = []
  const d = sub(b, a)
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const p = add(a, d, t)
    p[1] -= sag * 4 * t * (1 - t)
    pts.push(p)
    if (i > 0) k.tube(P.dark, pts[i - 1], p, r, r, 3)
  }
  return pts
}
