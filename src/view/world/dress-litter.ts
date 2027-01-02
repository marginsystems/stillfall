import type { Pane, Vec3 } from '../../sim/level.ts'
import type { Finish, Forge, Point } from './clock-forge.ts'
import { roll } from './dress-dice.ts'
import type { Roll } from './dress-dice.ts'

const UP: Vec3 = [0, 1, 0]
const SHEET = 1024
const ATLAS = 2048
const LEAVES = 8
const LEAF_CELL = 128
const PAPER: Vec3 = [192, 256, 128]
const LEAK = {
  narrow: [
    [0, 1088, 256, 448],
    [256, 1088, 256, 448],
  ],
  wide: [512, 1088, 512, 320],
}
const GRASS = 2
const SHRUB = 1

const paint = (layer: number, tint: Vec3, cover: number): Finish => ({ layer, metres: 1, tint, grime: cover })

export function leaf(g: Forge, [x, z]: Point, dice: Roll, lift = 0.004): void {
  const size = 0.036 + dice() * 0.034
  const kind = Math.floor(dice() * LEAVES)
  const curl = 0.1 + dice() * 0.5
  const cup = (dice() - 0.3) * 0.5
  const shade = 1 + dice() * 0.7
  const f = paint(0, [shade, shade * 0.94, shade * 0.82], 1)
  g.within([x, lift + dice() * 0.004, z], dice() * 6.283, () =>
    g.grid(
      f,
      [2, 3],
      (u, v) => {
        const p = (u - 0.5) * 2
        const q = (v - 0.5) * 2
        return [p * size, size * (curl * q * q * 0.35 + cup * p * p * 0.5 + 0.05), -q * size]
      },
      (_, u, v) => [((kind + u) * LEAF_CELL) / SHEET, (v * LEAF_CELL) / SHEET],
    ),
  )
}

const paperUv = (kind: number, u: number, v: number): Point => [
  ((kind + 0.01 + u * 0.98) * PAPER[0]) / SHEET,
  (PAPER[2] + (0.01 + v * 0.98) * PAPER[1]) / SHEET,
]

export function paper(g: Forge, [x, z]: Point, dice: Roll): void {
  const kind = Math.floor(dice() * 4)
  const shade = 0.72 + dice() * 0.35
  const bend = dice() * 0.02
  const fold = dice() * 6
  g.within([x, 0.005, z], dice() * 6.283, () =>
    g.grid(
      paint(0, [shade, shade * 0.97, shade * 0.9], 0.97),
      [4, 5],
      (u, v) => [(u - 0.5) * 0.21, bend * (1 + Math.sin(u * 5 + fold) * Math.cos(v * 4 + fold)), (0.5 - v) * 0.297],
      (_, u, v) => paperUv(kind, u, v),
    ),
  )
}

export function notice(g: Forge, at: Vec3, yaw: number, kind: number, high: number): void {
  const wide = high * 0.75
  g.within(at, yaw, () =>
    g.grid(
      paint(0, [0.86, 0.83, 0.76], 1),
      [3, 4],
      (u, v) => [(0.5 - u) * wide, (0.5 - v) * high, 0.004 + 0.014 * Math.max(0, v - 0.72) * (u > 0.5 ? 3 : 0.4)],
      (_, u, v) => paperUv(kind, 1 - u, v),
    ),
  )
}

export function tuft(g: Forge, [x, z]: Point, high: number, dice: Roll, kind = GRASS): void {
  const turn = dice() * 3.14
  const shade = (kind === GRASS ? 0.75 : 0.5) + dice() * 0.5
  const f = paint(kind, [shade, shade * (0.94 + dice() * 0.1), shade * 0.9], 1)
  const wide = high * (kind === GRASS ? 1.25 : 1.4)
  const u0 = (kind % 2) * 0.5
  const v0 = Math.floor(kind / 2) * 0.5
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * Math.PI) / 3
    const c = (Math.cos(a) * wide) / 2
    const s = (Math.sin(a) * wide) / 2
    const lx = (dice() - 0.5) * high * 0.35
    const lz = (dice() - 0.5) * high * 0.35
    g.quad(
      f,
      [
        [x - c, -0.01, z + s],
        [x + c, -0.01, z - s],
        [x + c + lx, high, z - s + lz],
        [x - c + lx, high, z + s + lz],
      ],
      [UP, UP, UP, UP],
      [
        [u0, v0 + 0.5],
        [u0 + 0.5, v0 + 0.5],
        [u0 + 0.5, v0],
        [u0, v0],
      ],
    )
  }
}

interface Streak {
  cell: readonly number[]
  across: number
  wide: number
  top: number
  high: number
  cover: number
}

export function stains(g: Forge, panes: readonly Pane[], inside: (x: number, y: number, z: number) => boolean): void {
  panes.forEach((p, i) => {
    const dice = roll(i * 97 + 5)
    const out: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)]
    if (inside(p.c[0] + out[0], p.c[1], p.c[2] + out[2])) return
    const sill = p.c[1] - p.h / 2 - 0.13
    const low = sill < 1.6
    const plinth = 0.5
    const run = low ? sill : 1.5 + dice() * 0.5
    const streaks: Streak[] = [
      { cell: LEAK.wide, across: 0, wide: p.w + 0.24, top: 0, high: run, cover: 0.8 },
      ...[-1, 1].map((s) => ({
        cell: LEAK.narrow[Math.floor(dice() * 2)],
        across: s * (p.w / 2 + 0.06 + dice() * 0.05),
        wide: 0.26 + dice() * 0.16,
        top: -0.02,
        high: run * (0.9 + dice() * 0.25),
        cover: 0.9,
      })),
    ]
    g.within([p.c[0] + out[0] * 0.166, 0, p.c[2] + out[2] * 0.166], p.yaw, () => {
      for (const s of streaks) {
        const y1 = sill - s.top
        const y0 = Math.max(0.01, y1 - s.high)
        const cuts = low ? [y1, Math.max(y0, plinth), y0] : [y1, y0]
        cuts.slice(1).forEach((lower, k) => {
          const upper = cuts[k]
          if (upper - lower < 0.01) return
          const z = low && k === 1 ? 0.052 : 0
          const [cx, cy, cw, ch] = s.cell
          const v = (y: number): number => (cy + 2 + ((y1 - y) / (y1 - y0)) * (ch - 4)) / ATLAS
          const u0 = (cx + 2) / ATLAS
          const u1 = (cx + cw - 2) / ATLAS
          const n: Vec3 = [0, 0, 1]
          const a = s.across - s.wide / 2
          const b = s.across + s.wide / 2
          g.quad(
            paint(0, [0.9, 0.86, 0.8], s.cover),
            [
              [a, lower, z],
              [b, lower, z],
              [b, upper, z],
              [a, upper, z],
            ],
            [n, n, n, n],
            [
              [u0, v(lower)],
              [u1, v(lower)],
              [u1, v(upper)],
              [u0, v(upper)],
            ],
          )
        })
      }
    })
  })
}

export const DEAD = SHRUB
