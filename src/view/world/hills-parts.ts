import type { Glows } from './hills-glow.ts'
import { add } from '../../sim/vec.ts'
import { KIND } from './hills-kit.ts'
import type { Kit, Paint, V } from './hills-kit.ts'

const paint = (r: number, g: number, b: number, glow = 0): Paint => ({ c: [r, g, b], glow })

export const P = {
  concrete: paint(0.36, 0.34, 0.31),
  pale: paint(0.4, 0.38, 0.35),
  white: paint(0.5, 0.49, 0.47),
  sand: paint(0.46, 0.37, 0.27),
  ochre: paint(0.46, 0.3, 0.16),
  brick: paint(0.3, 0.14, 0.09),
  teal: paint(0.13, 0.24, 0.23),
  olive: paint(0.17, 0.18, 0.11),
  dark: paint(0.07, 0.07, 0.07),
  steel: paint(0.16, 0.16, 0.17),
  rust: paint(0.26, 0.12, 0.07),
  roof: paint(0.14, 0.13, 0.13),
  red: paint(0.5, 0.09, 0.05),
  glass: paint(0.04, 0.05, 0.06),
  lit: paint(1, 0.55, 0.2, 0.75),
  dim: paint(1, 0.6, 0.28, 0.3),
}

const SHELL: Paint = { c: [0.34, 0.32, 0.29], kind: KIND.shell }

export const BEACON: V = [5, 0.5, 0.25]
export const LAMP: V = [1.1, 0.56, 0.19]

export interface Site {
  k: Kit
  glow: Glows
  rnd: () => number
}

function windows(s: Site, x0: number, x1: number, y: number, z: number, floors: number, share: number): void {
  const n = Math.max(1, Math.floor((x1 - x0) / 3.6))
  const step = (x1 - x0) / n
  for (let f = 0; f < floors; f++)
    for (let i = 0; i < n; i++) {
      const c = x0 + (i + 0.5) * step
      const wy = y + 1.3 + f * 3.6
      const r = s.rnd()
      const m = r < share * 0.18 ? P.lit : r < share * 0.4 ? P.dim : P.glass
      const hw = step * 0.3
      s.k.quad(
        m,
        [c - hw, wy, z + 0.12],
        [c + hw, wy, z + 0.12],
        [c + hw, wy + 1.7, z + 0.12],
        [c - hw, wy + 1.7, z + 0.12],
      )
      s.k.quad(
        m,
        [c + hw, wy, -z - 0.12],
        [c - hw, wy, -z - 0.12],
        [c - hw, wy + 1.7, -z - 0.12],
        [c + hw, wy + 1.7, -z - 0.12],
      )
    }
}

function within(k: Kit, x: number, y: number, z: number, yaw: number, body: () => void): void {
  const { ox, oy, oz, cs, sn } = k
  const w = k.world([x, y, z])
  const c = Math.cos(yaw)
  const n = Math.sin(yaw)
  k.ox = w[0]
  k.oy = w[1]
  k.oz = w[2]
  k.cs = cs * c - sn * n
  k.sn = sn * c + cs * n
  body()
  Object.assign(k, { ox, oy, oz, cs, sn })
}

export function block(
  s: Site,
  x: number,
  z: number,
  w: number,
  d: number,
  floors: number,
  wall: Paint,
  yaw = 0,
  share = 0.4,
): void {
  const k = s.k
  within(k, x, 0, z, yaw, () => {
    const h = floors * 3.6 + 0.8
    k.box(wall, -w / 2, -8, -d / 2, w / 2, h, d / 2, P.roof)
    k.box(P.pale, -w / 2 - 0.3, h - 0.3, -d / 2 - 0.3, w / 2 + 0.3, h + 0.6, d / 2 + 0.3, P.roof)
    k.box(P.concrete, -w / 2 - 0.2, -8, -d / 2 - 0.2, w / 2 + 0.2, 0.8, d / 2 + 0.2)
    windows(s, -w / 2 + 0.8, w / 2 - 0.8, 0.4, d / 2, floors, share)
    within(k, 0, 0, 0, Math.PI / 2, () => windows(s, -d / 2 + 0.8, d / 2 - 0.8, 0.4, w / 2, floors, share))
    if (w > 12) k.box(wall, -w / 4, h, -d / 4, 0, h + 3, d / 5, P.roof)
  })
}

export function hut(s: Site, x: number, z: number, w: number, d: number, wall: Paint, roof: Paint, yaw = 0): void {
  const k = s.k
  within(k, x, 0, z, yaw, () => {
    k.box(wall, -w / 2, -8, -d / 2, w / 2, 4, d / 2)
    k.gable(roof, wall, -w / 2, -d / 2, w / 2, d / 2, 4, d * 0.32)
    windows(s, -w / 2 + 0.6, w / 2 - 0.6, 0.2, d / 2, 1, 0.6)
  })
}

export function mast(s: Site, x: number, z: number, h: number, base = 5, phase = 0): void {
  const k = s.k
  const bays = Math.round(h / 8)
  const half = (y: number): number => base / 2 + (0.6 - base / 2) * (y / h)
  const leg = (i: number, y: number): V => {
    const a = (i / 3) * Math.PI * 2 + 0.5
    return [x + Math.cos(a) * half(y) * 1.2, y, z + Math.sin(a) * half(y) * 1.2]
  }
  const thick = Math.max(0.35, h / 140)
  for (let b = 0; b < bays; b++) {
    const y0 = (b / bays) * h
    const y1 = ((b + 1) / bays) * h
    const m = Math.floor(b / 1.5) % 2 ? P.white : P.red
    for (let i = 0; i < 3; i++) {
      k.beam(m, leg(i, b === 0 ? -3 : y0), leg(i, y1), thick)
      k.beam(m, leg(i, y0), leg(i + 1, y1), thick * 0.6)
      k.beam(m, leg(i, y1), leg(i + 1, y1), thick * 0.6)
    }
  }
  k.post(P.steel, x, h, z, h * 0.15, thick * 1.2, thick * 0.6, 5)
  k.post(P.steel, x, h * 0.78, z, 1, 3, 3, 8)
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.3
    const y = h * (0.62 + i * 0.1)
    k.tube(
      P.white,
      [x + Math.cos(a) * 1.5, y, z + Math.sin(a) * 1.5],
      [x + Math.cos(a) * 2.8, y, z + Math.sin(a) * 2.8],
      1.8,
      1.8,
      8,
      true,
    )
  }
  s.glow.add(k.world([x, h * 1.15 + 0.5, z]), BEACON, 8, 2.4, phase)
  s.glow.add(k.world([x, h * 0.55, z + 1.5]), BEACON, 5, 2.4, phase + 0.5)
}

export function observatory(s: Site, x: number, z: number, r: number): void {
  const k = s.k
  const h = r * 0.9
  k.post(P.pale, x, -8, z, h + 8, r * 1.05, r, 20, false)
  k.post(P.concrete, x, h - 0.8, z, 1.2, r * 1.12, r * 1.12, 20)
  k.dome(P.white, [x, h + 0.4, z], r, 20)
  const slit: [number, number][] = []
  for (let j = 0; j <= 7; j++) {
    const a = (j / 7) * 1.45
    slit.push([Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02])
  }
  k.lathe(P.dark, [x, h + 0.4, z], slit, 2, [0, 1, 0], 2.6, 3.0)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    within(k, x + Math.sin(a) * r * 1.02, 0, z + Math.cos(a) * r * 1.02, a, () =>
      k.quad(
        i % 3 ? P.lit : P.glass,
        [-1, h * 0.4, 0.15],
        [1, h * 0.4, 0.15],
        [1, h * 0.4 + 2.2, 0.15],
        [-1, h * 0.4 + 2.2, 0.15],
      ),
    )
  }
}

export function radome(s: Site, x: number, z: number, r: number, lift: number): void {
  const k = s.k
  k.post(P.concrete, x, -8, z, lift + 8, r * 0.8, r * 0.7, 12)
  k.dome(P.white, [x, lift + r * 0.55, z], r, 14, 1, -0.7)
}

export function dish(s: Site, x: number, z: number, r: number, aim: V): void {
  const k = s.k
  const h = r * 1.15
  k.post(P.concrete, x, -8, z, h * 0.6 + 8, r * 0.32, r * 0.24, 10)
  k.box(P.pale, x - r * 0.25, h * 0.6, z - r * 0.25, x + r * 0.25, h, z + r * 0.25)
  const at: V = [x, h + r * 0.1, z]
  const prof: [number, number][] = []
  for (let j = 0; j <= 5; j++) {
    const q = (j / 5) * r
    prof.push([Math.max(0.05, q), (q * q) / (r * 3.2)])
  }
  k.lathe(P.white, at, prof, 18, aim)
  const focus = add(at, aim, r * 0.85)
  const back = add(at, aim, -r * 0.25)
  k.tube(P.steel, back, at, r * 0.2, r * 0.35, 8)
  const side: V = [aim[2], 0, -aim[0]]
  const sl = Math.hypot(side[0], side[2]) || 1
  const u: V = [side[0] / sl, 0, side[2] / sl]
  const v: V = [aim[1] * u[2] - aim[2] * u[1], aim[2] * u[0] - aim[0] * u[2], aim[0] * u[1] - aim[1] * u[0]]
  const rim = add(at, aim, (r * r * 0.64) / (r * 3.2))
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78
    k.beam(P.steel, add(add(rim, u, Math.cos(a) * r * 0.8), v, Math.sin(a) * r * 0.8), focus, r * 0.03)
  }
  k.tube(P.dark, focus, add(focus, aim, r * 0.15), r * 0.08, r * 0.08, 6, true)
}

export function radarHead(k: Kit, w: number): void {
  k.post(P.steel, 0, 0, 0, 3, 1.2, 1, 8)
  const n = 8
  const pt = (i: number, j: number): V => {
    const x = (i / n - 0.5) * w
    const y = 3 + j * w * 0.11
    return [x, y, (x * x) / (w * 1.4) - j * 0.8]
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 3; j++)
      k.quad(j === 1 ? P.pale : P.white, pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1))
  k.beam(P.steel, [0, 2.5, 0], [0, 4, w * 0.4], 0.4)
  k.beam(P.steel, [-w * 0.4, 3, 1], [0, 1, 0], 0.4)
  k.beam(P.steel, [w * 0.4, 3, 1], [0, 1, 0], 0.4)
  k.box(P.red, -0.8, 3.4, w * 0.4 - 0.6, 0.8, 4.8, w * 0.4 + 0.6)
}

export function radarTower(s: Site, x: number, z: number, h: number): V {
  const k = s.k
  k.post(P.concrete, x, -8, z, h + 8, 4.5, 3.2, 10)
  k.post(P.pale, x, h - 4, z, 4, 6, 6, 10)
  k.post(P.lit, x, h - 3, z, 1.6, 6.1, 6.1, 10, false)
  return k.world([x, h, z])
}

export function tank(s: Site, x: number, z: number, r: number, h: number, m: Paint = P.pale): void {
  s.k.post(m, x, -6, z, h + 6, r, r, 12, false)
  s.k.dome(m, [x, h, z], r, 12, 0.35)
}

export function waterTower(s: Site, x: number, z: number): void {
  const k = s.k
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.78
    k.beam(
      P.steel,
      [x + Math.cos(a) * 4, -4, z + Math.sin(a) * 4],
      [x + Math.cos(a) * 2.8, 14, z + Math.sin(a) * 2.8],
      0.4,
    )
  }
  k.lathe(
    P.concrete,
    [x, 13, z],
    [
      [0.5, 0],
      [4.5, 2.5],
      [4.5, 7],
      [3, 8.5],
      [0.05, 9],
    ],
    12,
  )
}

export function stack(s: Site, x: number, z: number, h: number): V {
  const k = s.k
  k.post(P.brick, x, -6, z, h * 0.8 + 6, h * 0.07, h * 0.05, 10, false)
  k.post(P.white, x, h * 0.8, z, h * 0.1, h * 0.05, h * 0.048, 10, false)
  k.post(P.red, x, h * 0.9, z, h * 0.1, h * 0.048, h * 0.046, 10, false)
  return k.world([x, h, z])
}

export function lamp(s: Site, p: V, lit = true): void {
  const k = s.k
  k.place(p[0], p[1], p[2], 0, 1, k.vis, 8)
  k.post(P.steel, 0, -2, 0, 8, 0.22, 0.16, 4, false)
  k.box(P.lit, -0.35, 6, -0.35, 0.35, 6.4, 0.35)
  if (lit) s.glow.add([p[0], p[1] + 6.2, p[2]], LAMP, 3)
}

export function station(s: Site, w: number): void {
  const k = s.k
  k.box(P.concrete, -w / 2, -10, -8, w / 2, 9, 8, P.roof)
  k.box(P.teal, -w / 2 - 1.5, 9, -10, w / 2 + 1.5, 10.5, 11, P.roof)
  k.quad(P.dark, [-w / 4, 2, 8.15], [w / 4, 2, 8.15], [w / 4, 8.5, 8.15], [-w / 4, 8.5, 8.15])
  windows(s, -w / 2 + 0.5, -w / 4 - 0.5, 3, 8, 1, 0.9)
  windows(s, w / 4 + 0.5, w / 2 - 0.5, 3, 8, 1, 0.9)
}

export function pylon(k: Kit, h: number, span: number): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam(P.steel, [sx * 4, -4, sz * 4], [sx * 1, h, sz * 1], 0.55)
  for (let i = 1; i < 5; i++) {
    const y = (h * i) / 5
    const y0 = (h * (i - 1)) / 5
    const a = 4 - (3 * i) / 5
    const b = 4 - (3 * (i - 1)) / 5
    for (const sz of [-1, 1]) {
      k.beam(P.steel, [-b, y0, sz * b], [a, y, sz * a], 0.3)
      k.beam(P.steel, [-a, y, sz * a], [a, y, sz * a], 0.3)
    }
  }
  k.box(P.red, -span - 1.5, h, -1, span + 1.5, h + 1.6, 1)
}

export function cabin(k: Kit): void {
  k.beam(P.steel, [0, 0, 0], [0, -4, 0], 0.3)
  k.box(P.red, -2.6, -9, -3.6, 2.6, -6.6, 3.6)
  k.box(P.dim, -2.5, -6.6, -3.5, 2.5, -4.8, 3.5)
  k.box(P.white, -2.7, -4.8, -3.7, 2.7, -4, 3.7)
}

export function truck(k: Kit, body: Paint): void {
  k.box(P.dark, -1.4, 0, -4.5, 1.4, 1.2, 4.5)
  k.box(body, -1.6, 1.2, -4.6, 1.6, 4.2, 1.8)
  k.box(P.teal, -1.5, 1.2, 2.1, 1.5, 3.6, 4.6)
  k.quad(P.lit, [-1.3, 1.5, 4.7], [1.3, 1.5, 4.7], [1.3, 2.1, 4.7], [-1.3, 2.1, 4.7])
}

export function cooler(k: Kit, h: number, r: number): void {
  const foot = 0.08
  const legs = 30
  const wide = (t: number): number => r * (0.62 + 0.38 * ((t - 0.72) / 0.72) ** 2)
  const wall: [number, number][] = []
  for (let i = 0; i <= 20; i++) {
    const t = foot + ((1 - foot) * i) / 20
    wall.push([wide(t), t * h])
  }
  const lip = wide(1)
  wall.push([lip + 0.9, h + 0.3], [lip + 0.9, h + 1.5], [lip - 2.6, h + 1.5], [lip - 4, h - 4])
  k.lathe(SHELL, [0, 0, 0], wall, 64)
  k.post(P.dark, 0, -3, 0, foot * h + 3.5, wide(0) * 0.9, wide(foot) * 0.9, 32, false)
  k.vis = 0
  const spot = (i: number, t: number, y: number): V => {
    const a = (i / legs) * Math.PI * 2
    return [Math.cos(a) * wide(t), y, Math.sin(a) * wide(t)]
  }
  for (let i = 0; i < legs; i++)
    for (const side of [0, 1]) k.beam(P.concrete, spot(i + 0.5, 0, -3), spot(i + side, foot, foot * h + 0.4), 0.6)
}
