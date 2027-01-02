import type { Vec3 } from '../../sim/level.ts'
import type { Finish, Forge, Point } from './clock-forge.ts'

export interface Finishes {
  brass: Finish
  body: Finish
  steel: Finish
  rust: Finish
}

const RING: readonly Point[] = [
  [1.066, 0.07],
  [1.062, 0.092],
  [1.046, 0.114],
  [1.018, 0.122],
  [0.992, 0.112],
  [0.978, 0.085],
  [0.972, -0.02],
]
const COLLAR: readonly Point[] = [
  [1.18, -0.05],
  [1.178, 0.022],
  [1.16, 0.06],
  [1.125, 0.084],
  [1.085, 0.088],
  [1.06, 0.072],
]
const FINIAL: readonly Point[] = [
  [0.34, 1.98],
  [0.3, 2.05],
  [0.12, 2.1],
  [0.1, 2.18],
  [0.2, 2.28],
  [0.22, 2.38],
  [0.17, 2.5],
  [0.06, 2.58],
  [0.03, 2.9],
  [0.001, 3.1],
]
const SCREW: readonly Point[] = [
  [0.007, 0],
  [0.007, 0.004],
  [0.001, 0.006],
]
const ROOF: readonly Point[] = [
  [2.02, 1.44],
  [1.1, 1.66],
  [0.34, 1.92],
  [0.3, 2],
]

const scaled = (list: readonly Point[], k: number): Point[] => list.map(([r, h]) => [r * k, h * k])

const round = (r: number): number => (r > 1 ? 64 : 40)

function bezel(g: Forge, f: Finishes, r: number, sides: number): void {
  g.lathe(f.brass, 'z', scaled(RING, r), sides)
  g.lathe(f.body, 'z', scaled(COLLAR, r), sides)
}

export function wallCase(g: Forge, f: Finishes, r: number, depth: number): void {
  bezel(g, f, r, round(r))
  const rim: Point[] = [
    [0.001, -depth],
    [1.15 * r, -depth],
    [1.18 * r, -0.05 * r],
  ]
  g.lathe(f.body, 'z', rim, round(r))
}

export function drumCase(g: Forge, f: Finishes, r: number, half: number): void {
  for (const turn of [0, Math.PI])
    g.within([0, 0, 0], turn, () => g.within([0, 0, half], 0, () => bezel(g, f, r, round(r))))
  const k = half - 0.05 * r
  const wall: Point[] = [
    [1.18 * r, -k],
    [1.155 * r, -k + 0.02 * r],
    [1.15 * r, -0.05 * r],
    [1.18 * r, -0.04 * r],
    [1.18 * r, 0.04 * r],
    [1.15 * r, 0.05 * r],
    [1.155 * r, k - 0.02 * r],
    [1.18 * r, k],
  ]
  g.lathe(f.body, 'z', wall, round(r))
}

function hangers(g: Forge, f: Finishes, r: number, top: number): void {
  for (const x of [-0.3 * r, 0.3 * r]) {
    const low = 1.12 * r
    g.tube(
      f.body,
      [
        [x, top, 0],
        [x, low, 0],
      ],
      0.019,
      10,
    )
    g.within([x, low + 0.02, 0], 0, () =>
      g.lathe(
        f.brass,
        'y',
        [
          [0.034, 0],
          [0.034, 0.03],
          [0.021, 0.042],
        ],
        12,
      ),
    )
  }
}

export function bracket(g: Forge, f: Finishes, r: number, reach: number): void {
  const side = Math.sign(reach)
  const arm = 1.18 * r + 0.16
  const low = -1.18 * r
  const from = reach - side * 0.05
  const tip = -side * 0.62 * r
  hangers(g, f, r, arm)
  g.tube(
    f.body,
    [
      [from, arm, 0],
      [tip, arm, 0],
    ],
    0.032,
    14,
  )
  g.box(f.body, [Math.min(reach, from), low + 0.12, -0.1], [Math.max(reach, from), arm + 0.2, 0.1], 0.012)
  const bend: Vec3[] = []
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2)
    const out = Math.abs(reach) - 1.26 * r
    bend.push([from - side * out * (1 - Math.cos(a)), low + 0.24 + (arm - low - 0.26) * Math.sin(a), 0])
  }
  g.tube(f.body, bend, 0.018, 8)
  for (const y of [low + 0.18, arm + 0.14])
    for (const z of [-0.065, 0.065]) {
      const x = from - side * 0.014
      g.box(f.brass, [Math.min(x, from), y - 0.014, z - 0.014], [Math.max(x, from), y + 0.014, z + 0.014], 0.005)
    }
}

export function hung(g: Forge, f: Finishes, r: number, reach: number): void {
  hangers(g, f, r, reach)
  g.box(f.body, [-0.5 * r, reach - 0.03, -0.06], [0.5 * r, reach + 0.02, 0.06], 0.01)
}

export function fourFaces(g: Forge, f: Finishes, r: number): void {
  const a = 1.24 * r
  g.box(f.body, [-a, -a, -a], [a, a, a], 0.15 * r)
  for (let i = 0; i < 4; i++)
    g.within([0, 0, 0], (i * Math.PI) / 2, () => g.within([0, 0, a + 0.03 * r], 0, () => bezel(g, f, r, round(r))))
  const slab = (y0: number, y1: number, w: number, finish: Finish): void =>
    g.box(finish, [-w * r, y0 * r, -w * r], [w * r, y1 * r, w * r], 0.03 * r)
  slab(1.2, 1.28, 1.32, f.body)
  slab(1.28, 1.33, 1.36, f.brass)
  slab(1.33, 1.44, 1.46, f.body)
  slab(-1.3, -1.2, 1.3, f.body)
  slab(-1.36, -1.3, 1.18, f.brass)
  slab(-1.5, -1.36, 1.02, f.body)
  g.lathe(f.body, 'y', scaled(ROOF, r), 4, Math.PI / 4)
  g.lathe(f.brass, 'y', scaled(FINIAL, r), 20)
}

export function column(g: Forge, f: Finishes, top: number, r: number): void {
  g.box(f.body, [-0.27, 0, -0.27], [0.27, 0.07, 0.27], 0.015)
  for (const x of [-0.21, 0.21])
    for (const z of [-0.21, 0.21])
      g.within([x, 0.07, z], 0, () =>
        g.lathe(
          f.rust,
          'y',
          [
            [0.026, 0],
            [0.026, 0.03],
            [0.012, 0.032],
            [0.001, 0.055],
          ],
          6,
        ),
      )
  const shaft: Point[] = [
    [0.22, 0.07],
    [0.215, 0.13],
    [0.17, 0.17],
    [0.155, 0.62],
    [0.175, 0.65],
    [0.175, 0.7],
    [0.12, 0.77],
    [0.105, top * 0.55],
    [0.09, top - 0.42],
  ]
  g.lathe(f.body, 'y', shaft, 28)
  const collar = Array.from({ length: 11 }, (_, i): Point => {
    const t = (i / 10) * Math.PI
    return [0.092 + 0.045 * Math.sin(t), top - 0.37 - 0.05 * Math.cos(t)]
  })
  g.lathe(f.brass, 'y', collar, 28)
  const cup: Point[] = [
    [0.09, top - 0.32],
    [0.1, top - 0.2],
    [0.5 * r, top - 0.06],
    [0.95 * r, top],
    [0.95 * r, top + 0.02],
  ]
  g.lathe(f.body, 'y', cup, 28)
}

export function rails(g: Forge, f: Finishes, r: number, back: number, depth: number): void {
  for (const y of [-0.62 * r, 0.62 * r])
    g.box(f.steel, [-1.05 * r, y - 0.05, -back - depth], [1.05 * r, y + 0.05, -back], 0.01)
  for (const x of [-0.45 * r, 0.45 * r])
    g.box(f.steel, [x - 0.04, -0.95 * r, -back - depth + 0.02], [x + 0.04, 0.95 * r, -back - 0.01], 0.01)
}

export function panel(g: Forge, f: Finishes, count: number, r: number): void {
  const pitch = 2.75 * r
  const w = (count * pitch) / 2 + 0.03
  const deep = 0.05
  g.box(f.body, [-w, -1.95 * r, -deep], [w, 1.7 * r, 0], 0.008)
  for (const x of [-w + 0.018, w - 0.018])
    for (const y of [-1.75 * r, 1.5 * r]) g.within([x, y, 0], 0, () => g.lathe(f.brass, 'z', SCREW, 8))
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * pitch
    g.within([x, 0, 0.05 * r], 0, () => bezel(g, f, r, 36))
    g.box(f.brass, [x - 0.55 * r, -1.66 * r, -0.001], [x + 0.55 * r, -1.4 * r, 0.003], 0.002)
  }
}
