import type { Field } from './hills-field.ts'
import { KIND } from './hills-kit.ts'
import type { Kit, Paint, V } from './hills-kit.ts'
import { fbm, noise, offCore, polar, segment } from './hills-land.ts'
import type { Spot } from './hills-land.ts'

export interface Keep {
  a: Spot
  b: Spot
  r: number
}

const LEAVES: V[] = [
  [0.075, 0.07, 0.038],
  [0.095, 0.082, 0.045],
  [0.06, 0.062, 0.036],
  [0.115, 0.095, 0.05],
]
const BARK: Paint = { c: [0.08, 0.06, 0.05] }

const leaf = (rnd: () => number): Paint => {
  const c = LEAVES[Math.floor(rnd() * LEAVES.length)]
  const g = 0.8 + rnd() * 0.4
  return { c: [c[0] * g, c[1] * g, c[2] * g], kind: KIND.leaf }
}

export function poplar(k: Kit, f: Field, rnd: () => number, x: number, z: number, h: number): void {
  const y = f.at(x, z)
  k.place(x, y - 0.5, z, rnd() * 6, 1, f.sun(x, y + h * 0.7, z))
  const seed = rnd() * 50
  k.blob(
    leaf(rnd),
    [0, h * 0.52, 0],
    [h * 0.13, h * 0.5, h * 0.13],
    6,
    4,
    (d) => 0.85 + noise(d[0] * 2 + seed, d[1] * 3 + d[2]) * 0.4,
    false,
    -0.8,
  )
}

export function tree(k: Kit, f: Field, rnd: () => number, x: number, z: number, h: number): void {
  const y = f.at(x, z)
  k.place(x, y - 0.5, z, rnd() * 6, 1, f.sun(x, y + h * 0.7, z))
  const seed = rnd() * 50
  const m = leaf(rnd)
  k.post(BARK, 0, 0, 0, h * 0.5, h * 0.06, h * 0.035, 4, false)
  const warp = (d: V): number => 0.65 + noise(d[0] * 2.2 + seed, d[2] * 2.2 + d[1] * 1.7) * 0.75
  const wide = 0.8 + rnd() * 0.5
  k.blob(m, [0, h * 0.6, 0], [h * 0.3 * wide, h * 0.3, h * 0.28 * wide], 7, 4, warp, false, -0.7)
  for (let i = 0; i < 2; i++) {
    const a = i * 3 + rnd()
    const o = h * (0.18 + rnd() * 0.12) * wide
    const r = h * (0.16 + rnd() * 0.1)
    k.blob(
      m,
      [Math.cos(a) * o, h * (0.42 + rnd() * 0.35), Math.sin(a) * o],
      [r * 1.15, r, r * 1.15],
      5,
      3,
      warp,
      false,
      -0.7,
    )
  }
}

function bare(k: Kit, rnd: () => number, x: number, y: number, z: number, h: number): void {
  k.place(x, y - h * 0.05, z, rnd() * 6, 1, 0.5)
  const grow = (from: V, lean: V, size: number, thick: number, depth: number): void => {
    const to: V = [from[0] + lean[0] * size, from[1] + lean[1] * size, from[2] + lean[2] * size]
    k.tube(BARK, from, to, thick, thick * 0.62, 3)
    if (depth === 0) return
    const n = depth === 3 ? 4 : 3
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + rnd() * 1.6
      const out = 0.45 + rnd() * 0.5
      const way: V = [lean[0] * 0.6 + Math.cos(a) * out, lean[1] * 0.7 + 0.25, lean[2] * 0.6 + Math.sin(a) * out]
      grow(i === 0 ? to : mid(from, to, 0.55 + rnd() * 0.4), way, size * (0.55 + rnd() * 0.2), thick * 0.5, depth - 1)
    }
  }
  grow([0, 0, 0], [(rnd() - 0.5) * 0.35, 1, (rnd() - 0.5) * 0.35], h * 0.42, h * 0.026, 3)
}

const mid = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

function bush(k: Kit, rnd: () => number, x: number, y: number, z: number, h: number, vis: number): void {
  k.place(x, y - h * 0.15, z, rnd() * 6, 1, vis)
  const seed = rnd() * 50
  k.blob(
    leaf(rnd),
    [0, h * 0.3, 0],
    [h * 0.8, h * 0.6, h * 0.7],
    6,
    3,
    (d) => 0.7 + noise(d[0] * 2 + seed, d[2] * 2 + d[1]) * 0.6,
    false,
    -0.4,
  )
}

function crag(k: Kit, rnd: () => number, x: number, y: number, z: number, h: number, vis: number, yaw: number): void {
  k.place(x, y - h * 0.45, z, yaw, 1, vis, h)
  const seed = rnd() * 50
  const g = 0.8 + rnd() * 0.3
  const m: Paint = { c: [g, g * 0.95, g * 0.92], kind: KIND.rock }
  const warp = (d: V): number => {
    const n = noise(d[0] * 1.7 + seed, d[2] * 1.7 + d[1] * 2.1)
    const ledge = Math.abs(((d[1] + 1) * 2.5) % 1) < 0.5 ? 0.08 : 0
    return 0.72 + n * 0.5 + ledge
  }
  k.blob(m, [0, 0, 0], [h * 1.3, h * 1.1, h], 7, 4, warp, false, -0.2)
}

export function scatter(k: Kit, f: Field, rnd: () => number, keep: Keep[]): void {
  const free = (x: number, z: number, pad: number): boolean =>
    (offCore(x, z) > 0.2 || z > 0) && !keep.some((q) => segment(x, z, q.a, q.b) < q.r + pad)

  let groves = 0
  for (let tries = 0; tries < 3000 && groves < 70; tries++) {
    const r = 270 + Math.pow(rnd(), 1.3) * 650
    const [cx, cz] = polar(rnd() * 360 - 180, r)
    if (!free(cx, cz, 20)) continue
    const y = f.at(cx, cz)
    const lush = fbm(cx / 160 + 31, cz / 160, 3)
    const hollow = (f.at(cx + 40, cz) + f.at(cx - 40, cz) + f.at(cx, cz + 40) + f.at(cx, cz - 40)) / 4 - y
    if (lush < 0.5 && hollow < 3) continue
    if (f.slope(cx, cz) > 0.6 || y > 200) continue
    groves++
    const vis = f.sun(cx, y + 6, cz)
    const spread = 18 + rnd() * 30
    const grow = 1 + r / 900
    const n = 8 + Math.floor(rnd() * 10)
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28
      const d = Math.sqrt(rnd()) * spread
      const x = cx + Math.cos(a) * d
      const z = cz + Math.sin(a) * d
      if (!free(x, z, 4)) continue
      if (i % 4 === 0) tree(k, f, rnd, x, z, (7 + rnd() * 6) * grow)
      else bush(k, rnd, x, f.at(x, z), z, (3 + rnd() * 3) * grow, vis)
    }
  }

  let crags = 0
  for (let tries = 0; tries < 3000 && crags < 40; tries++) {
    const r = 280 + rnd() * 800
    const [cx, cz] = polar(rnd() * 360 - 180, r)
    if (!free(cx, cz, 25)) continue
    const y = f.at(cx, cz)
    const sl = f.slope(cx, cz)
    if (y < 30 || sl < 0.35 || sl > 0.75) continue
    crags++
    const vis = f.sun(cx, y + 8, cz)
    const yaw = Math.atan2(f.at(cx, cz + 8) - f.at(cx, cz - 8), f.at(cx + 8, cz) - f.at(cx - 8, cz))
    const size = (3.5 + rnd() * 5) * (1 + r / 900)
    const n = 2 + Math.floor(rnd() * 4)
    for (let i = 0; i < n; i++) {
      const o = (i - n / 2) * size * 1.3
      const x = cx - Math.sin(yaw) * o + (rnd() - 0.5) * size
      const z = cz + Math.cos(yaw) * o + (rnd() - 0.5) * size
      crag(k, rnd, x, f.at(x, z), z, size * (0.5 + rnd() * 0.7), vis, -yaw - Math.PI / 2 + (rnd() - 0.5) * 0.5)
    }
  }
}

const CREST = { from: -17, to: 15, eye: 45, near: 430, far: 2400 }

function crest(f: Field, bearing: number): { r: number; rise: number } {
  let best = { r: CREST.near, rise: -1 }
  for (let r = CREST.near; r < CREST.far; r += 12) {
    const [x, z] = polar(bearing, r)
    const rise = (f.at(x, z) - 2) / Math.hypot(x, z - CREST.eye)
    if (rise > best.rise) best = { r, rise }
  }
  return best
}

export function ridge(k: Kit, f: Field, rnd: () => number, keep: Keep[]): void {
  const free = (x: number, z: number): boolean => !keep.some((q) => segment(x, z, q.a, q.b) < q.r + 4)
  for (let b = CREST.from; b < CREST.to; b += 0.16 + rnd() * 0.5) {
    const top = crest(f, b)
    const [x, z] = polar(b, top.r - rnd() * 14)
    if (!free(x, z) || noise(b * 0.55 + 9, 4.2) < 0.4) continue
    const h = (3.4 + rnd() * 3.6) * Math.min(2.2, top.r / 700)
    if (rnd() < 0.34) bare(k, rnd, x, f.at(x, z), z, h * 1.5)
    else bush(k, rnd, x, f.at(x, z), z, h * 0.32, 0.5)
  }
  for (let i = 0; i < 150; i++) {
    const b = CREST.from + rnd() * (CREST.to - CREST.from)
    const top = crest(f, b).r
    const [x, z] = polar(b, CREST.near * 0.8 + Math.sqrt(rnd()) * (top - CREST.near * 0.8))
    if (!free(x, z) || fbm(x / 60 + 7, z / 60, 2) < 0.42) continue
    const y = f.at(x, z)
    const vis = f.sun(x, y + 4, z)
    if (i % 5 === 0) crag(k, rnd, x, y, z, 2 + rnd() * 3.5, vis, rnd() * 6)
    else bush(k, rnd, x, y, z, 2 + rnd() * 2.6, vis)
  }
}
