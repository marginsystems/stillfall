import { BufferAttribute } from 'three'
import type { BufferGeometry } from 'three'
import type { Vec3 } from '../../sim/level.ts'
import type { Finish, Forge, Point } from './clock-forge.ts'
import { roll } from './dress-dice.ts'
import type { Roll } from './dress-dice.ts'
import type { Piece } from './dress-window.ts'
import { value } from './land.ts'

export interface Stones {
  kerb: Finish
  concrete: Finish
  trim: Finish
  rubble: Finish
  brick: Finish
  torn: Finish
  rust: Finish
  brass: Finish
}

export const HEAPS: readonly Vec3[] = [
  [-6.5, 26, 0.8],
  [8, 40, 1],
  [20, 10, 1.2],
  [28, 22, 1.4],
  [-20, 5, 1.6],
  [14, -50, 1.5],
]
const KERB = { x: 5.2, half: 0.1, top: 0.1, long: 2 }
const WIDE = 1.35
const PROFILE: readonly Point[] = [
  [-0.1, -0.05],
  [-0.1, 0.078],
  [-0.1, 0.091],
  [-0.092, 0.1],
  [-0.076, 0.1],
  [0.062, 0.1],
  [0.081, 0.097],
  [0.095, 0.085],
  [0.1, 0.067],
  [0.1, -0.05],
]
const PLAIN: readonly Point[] = [
  [-0.1, -0.05],
  [-0.1, 0.09],
  [-0.084, 0.1],
  [0.074, 0.1],
  [0.099, 0.079],
  [0.1, -0.05],
]
const runs = (line: readonly Point[]): number[] =>
  line.map((_, k) => line.slice(1, k + 1).reduce((s, [x, y], i) => s + Math.hypot(x - line[i][0], y - line[i][1]), 0))
const RUN = runs(PROFILE)
const PLAIN_RUN = runs(PLAIN)
const TEXTURE = 400

export function sweep(g: BufferGeometry, stones: Map<string, Point>): void {
  const index = g.index
  if (!index) return
  const at = g.getAttribute('position')
  const kept = index.array.slice()
  const isKerb = (i: number): boolean =>
    Math.abs(Math.abs(at.getX(i)) - KERB.x) < 0.105 && Math.abs(at.getY(i) - 0.04) < 0.065
  const isHeap = (i: number): boolean =>
    at.getY(i) < 0.75 &&
    HEAPS.some(([x, z, r]) => Math.max(Math.abs(at.getX(i) - x), Math.abs(at.getZ(i) - z)) < r * WIDE)
  let n = 0
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]
    if (corners.every(isKerb)) {
      const side = Math.sign(at.getX(corners[0]))
      const z = Math.floor(at.getZ(corners[0]) / KERB.long) * KERB.long
      stones.set(`${side}/${z}`, [side, z])
      continue
    }
    if (corners.every(isHeap)) continue
    for (const i of corners) kept[n++] = i
  }
  if (n < index.count) g.setIndex(new BufferAttribute(kept.subarray(0, n), 1))
}

const cutOff = (p: Vec3, n: Vec3, reach: number): Vec3 => {
  const over = Math.max(0, p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - reach)
  return [p[0] - n[0] * over, p[1] - n[1] * over, p[2] - n[2] * over]
}

const unit = (x: number, y: number, z: number): Vec3 => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}

function lid(g: Forge, f: Finish, ring: readonly Vec3[], centre: Vec3, n: Vec3, map: (p: Vec3) => Point): void {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    g.quad(f, [centre, a, b], [n, n, n], [map(centre), map(a), map(b)])
  })
}

interface Dent {
  at: Vec3
  r: number
}

const pushIn = (p: Vec3, d: Dent): Vec3 => {
  const v = [p[0] - d.at[0], p[1] - d.at[1], p[2] - d.at[2]]
  const l = Math.hypot(v[0], v[1], v[2])
  if (l >= d.r || l < 1e-5) return p
  const k = d.r / l
  return [d.at[0] + v[0] * k, d.at[1] + v[1] * k, d.at[2] + v[2] * k]
}

function kerbStone(g: Forge, f: Finish, long: number, steps: number, dice: Roll): void {
  const seed = dice() * TEXTURE
  const breaks = [-1, 1].map((end) => {
    const n = unit(0.55 + dice() * 0.5, 0.5 + dice() * 0.5, end * (0.35 + dice() * 0.8))
    const corner = n[0] * 0.1 + n[1] * 0.1 + Math.abs(n[2]) * (long / 2)
    return { n, reach: corner - (dice() < 0.28 ? 0.016 + dice() * 0.045 : 0.003) }
  })
  const chips = Array.from({ length: 2 + Math.floor(dice() * 5) }, (): Dent => {
    const r = 0.035 + dice() * 0.07
    const deep = 0.008 + dice() ** 2 * 0.022
    const off = (r - deep) * 0.7071
    const front = dice() < 0.75
    return { at: [(front ? 0.09 : -0.094) + off * (front ? 1 : -1), 0.092 + off, (dice() - 0.5) * long], r }
  })
  const lean = (dice() - 0.5) * 0.03
  const sink = (dice() - 0.7) * 0.008
  const last = PROFILE.length - 1
  const at = (u: number, v: number): Vec3 => {
    const k = Math.round(v * last)
    const [x, y] = PROFILE[k]
    const z = (u - 0.5) * long
    const pit = (value(z * 21 + seed, k * 1.7) - 0.5) * 0.0026
    let p: Vec3 = [x - Math.sign(x) * Math.abs(pit), y + pit, z]
    for (const b of breaks) p = cutOff(p, b.n, b.reach)
    for (const c of chips) p = pushIn(p, c)
    return [p[0], p[1] + sink + x * lean, p[2]]
  }
  g.grid(f, [steps, last], at, (p, _, v) => [p[2] + seed, RUN[Math.round(v * last)]])
  for (const end of [0, 1]) {
    const ring = PROFILE.map((_, k) => at(end, k / last))
    lid(g, f, ring, [0, 0.03, (end - 0.5) * long], [0, 0, end * 2 - 1], (p) => [p[0] + seed, p[1]])
  }
}

function plainStone(g: Forge, f: Finish, long: number, dice: Roll): void {
  const seed = dice() * TEXTURE
  const last = PLAIN.length - 1
  const at = (u: number, v: number): Vec3 => {
    const [x, y] = PLAIN[Math.round(v * last)]
    return [x, y, (u - 0.5) * long]
  }
  g.grid(f, [1, last], at, (p, _, v) => [p[2] + seed, PLAIN_RUN[Math.round(v * last)]])
  for (const end of [0, 1]) {
    const ring = PLAIN.map((_, k) => at(end, k / last))
    lid(g, f, ring, [0, 0.03, (end - 0.5) * long], [0, 0, end * 2 - 1], (p) => [p[0] + seed, p[1]])
  }
}

export function kerbs(g: Forge, f: Finish, stones: Iterable<Point>, steps: number): Piece[] {
  const out: Piece[] = []
  for (const [side, z] of stones) {
    const dice = roll(z * 31 + side * 7 + 4001)
    const long = KERB.long / 2
    for (const half of [0, 1]) {
      const shade = 0.72 + dice() * 0.34
      const own = { ...f, tint: f.tint.map((c) => c * shade) as Vec3 }
      const at: Vec3 = [side * KERB.x + (dice() - 0.5) * 0.007, 0, z + long * (half + 0.5)]
      const turn = (side > 0 ? Math.PI : 0) + (dice() - 0.5) * 0.008
      const real = long - 0.014 - dice() * 0.012
      const chips = roll(z * 97 + side * 13 + half * 5 + 8009)
      out.push({
        z: at[2],
        build: () =>
          g.within(at, turn, () =>
            steps > 1 ? kerbStone(g, own, real, steps, chips) : plainStone(g, own, real, chips),
          ),
      })
    }
  }
  return out
}

function facet(g: Forge, f: Finish, ring: readonly Vec3[], shift: number): void {
  const [a, b, c, d] = ring
  const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const h = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]
  const n = unit(e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0])
  const flat = Math.abs(n[1]) > 0.6 ? [0, 2] : Math.abs(n[0]) > 0.6 ? [2, 1] : [0, 1]
  g.quad(
    f,
    ring,
    ring.map(() => n),
    ring.map((p): Point => [p[flat[0]] + shift, p[flat[1]] + shift]),
  )
}

function chunk(g: Forge, f: Finish, size: Vec3, dice: Roll, [sides, rings]: Point): void {
  const cuts = Array.from({ length: 9 }, () => ({
    n: unit(dice() - 0.5, dice() - 0.5, dice() - 0.5),
    reach: 0.48 + dice() * 0.3,
  }))
  const at = (i: number, j: number): Vec3 => {
    const a = (i / sides) * Math.PI * 2
    const b = (j / rings) * Math.PI
    let p: Vec3 = [Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)]
    for (const c of cuts) p = cutOff(p, c.n, c.reach)
    return [p[0] * size[0], p[1] * size[1], p[2] * size[2]]
  }
  const shift = dice()
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < sides; i++) facet(g, f, [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], shift)
}

function shard(g: Forge, [face, torn]: readonly Finish[], r: number, thick: number, dice: Roll, per: number): void {
  const corners = 5 + Math.floor(dice() * 3)
  const outline: Point[] = Array.from({ length: corners }, (_, i) => {
    const a = ((i + (dice() - 0.5) * 0.7) / corners) * Math.PI * 2
    const d = r * (0.62 + dice() * 0.55)
    return [Math.cos(a) * d * 1.25, -Math.sin(a) * d]
  })
  const rim: Point[] = outline.flatMap((a, i) => {
    const b = outline[(i + 1) % corners]
    return Array.from({ length: per }, (_, k): Point => {
      const t = k / per
      const wave = 1 - (k ? dice() * 0.07 : 0)
      return [(a[0] + (b[0] - a[0]) * t) * wave, (a[1] + (b[1] - a[1]) * t) * wave]
    })
  })
  const levels = per > 2 ? [1, 0.86, 0.35, -0.3, -0.84, -1] : [1, 0.84, -0.84, -1]
  const rings = levels.map((h, j) =>
    rim.map(([x, z]): Vec3 => {
      const k = j === 0 || j === levels.length - 1 ? 0.955 : 1 - (j > 1 && j < 4 ? dice() * 0.1 : dice() * 0.03)
      return [x * k, (h * thick) / 2, z * k]
    }),
  )
  const shift = dice() * 3
  const flat = (p: Vec3): Point => [p[0] + shift, p[2]]
  lid(g, face, rings[0], [0, thick / 2, 0], [0, 1, 0], flat)
  lid(g, face, rings[rings.length - 1], [0, -thick / 2, 0], [0, -1, 0], flat)
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < rim.length; i++) {
      const n = (i + 1) % rim.length
      const ring = [rings[j][i], rings[j + 1][i], rings[j + 1][n], rings[j][n]]
      facet(g, torn, ring, shift)
    }
}

export function pebble(g: Forge, f: Finish, [x, z]: Point, s: number, dice: Roll): void {
  const size: Vec3 = [s * (0.8 + dice() * 0.5), s * (0.45 + dice() * 0.35), s * (0.7 + dice() * 0.5)]
  g.within([x, size[1] * 0.25, z], dice() * 6.3, () => chunk(g, f, size, dice, s > 0.018 ? [6, 3] : [5, 2]), [
    dice() * 0.6,
    dice() * 0.6,
  ])
}

type Spot = (spread: number) => { at: Vec3; yaw: number }

function ground([x, z, r]: Vec3, dice: Roll): { mound: (px: number, pz: number) => number; place: Spot; seed: number } {
  const seed = Math.abs(x * 3.7 + z * 1.3)
  const mound = (px: number, pz: number): number => {
    const d = Math.hypot(px, pz) / r + (value(px * 2.1 + seed, pz * 2.1) - 0.5) * 0.7
    const k = Math.max(0, 1 - d)
    return k > 0 ? r * 0.36 * k ** 0.9 * (0.55 + 0.9 * value(px * 6 + seed, pz * 6)) - 0.012 : -0.05
  }
  const place: Spot = (spread) => {
    const a = dice() * 6.283
    const d = Math.sqrt(dice()) * spread * r
    const px = Math.cos(a) * d
    const pz = Math.sin(a) * d
    return { at: [px, Math.max(0, mound(px, pz)), pz], yaw: dice() * 6.283 }
  }
  return { mound, place, seed }
}

export function crumbs(g: Forge, looks: readonly Finish[], h: Vec3): Piece {
  const [x, z, r] = h
  const dice = roll(Math.round(Math.abs(x * 71 + z * 13)) + 911)
  const { place } = ground(h, dice)
  const build = (): void => {
    for (let i = 0; i < 60 + r * 50; i++) {
      const { at } = place(1.3)
      const s = 0.012 + dice() ** 2 * 0.035
      g.within([x + at[0], at[1], z + at[2]], 0, () => pebble(g, looks[i % looks.length], [0, 0], s, dice))
    }
  }
  return { z, build }
}

export function heap(g: Forge, m: Stones, h: Vec3): void {
  const [x, z, r] = h
  const dice = roll(Math.round(Math.abs(x * 71 + z * 13)) + 11)
  const { mound, place, seed } = ground(h, dice)
  const near = Math.abs(x) < 9
  const cells = near ? 26 : 16
  const wide = r * 2.6
  g.within([x, 0, z], 0, () => {
    g.grid(
      m.rubble,
      [cells, cells],
      (u, v) => [(u - 0.5) * wide, mound((u - 0.5) * wide, (0.5 - v) * wide), (0.5 - v) * wide],
      (p) => [p[0] + seed, p[2]],
    )
    const blocks = [m.concrete, m.trim, m.concrete, m.kerb]
    const big = Math.round(9 + r * 9)
    for (let i = 0; i < big; i++) {
      const { at, yaw } = place(0.8)
      const size = (0.07 + dice() ** 1.6 * 0.13) * (0.8 + r * 0.25)
      const thick = 0.045 + dice() * 0.05
      g.within(
        [at[0], at[1] + thick * 0.5 + size * 0.12, at[2]],
        yaw,
        () => shard(g, [blocks[i % 4], m.torn], size, thick, dice, near ? 4 : 2),
        [(dice() - 0.5) * 1.3, (dice() - 0.5) * 1.3],
      )
    }
    for (let i = 0; i < big * 1.6; i++) {
      const { at, yaw } = place(1)
      const s = 0.03 + dice() ** 2 * 0.045
      g.within([at[0], at[1] + s * 0.3, at[2]], yaw, () =>
        chunk(g, i % 3 ? m.torn : m.brick, [s * 1.3, s * 0.8, s], dice, near ? [8, 5] : [6, 3]),
      )
    }
    const bricks = Math.round(7 + r * 9)
    for (let i = 0; i < bricks; i++) {
      const { at, yaw } = place(1.05)
      const long = dice() < 0.45 ? 0.12 : 0.045 + dice() * 0.05
      const shade = 0.7 + dice() * 0.5
      const own = { ...m.brick, tint: m.brick.tint.map((c) => c * shade) as Vec3 }
      g.within(
        [at[0], at[1] + 0.032, at[2]],
        yaw,
        () => g.box(own, [-long, -0.035, -0.057], [long, 0.035, 0.057], 0.007),
        [(dice() - 0.5) * 0.9, (dice() - 0.5) * 0.9],
      )
    }
    for (let i = 0; i < 2; i++) {
      const { at, yaw } = place(0.5)
      const l = 0.35 + dice() * 0.35
      const bar = Array.from({ length: 7 }, (_, k): Vec3 => {
        const t = k / 6
        return [l * t, 0.02 + 0.3 * l * t + 0.35 * l * t * t, 0.12 * Math.sin(t * 2.4 + i)]
      })
      g.within([at[0], at[1], at[2]], yaw, () => g.tube(m.rust, bar, 0.007, 6))
    }
  })
}
