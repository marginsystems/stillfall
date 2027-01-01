import { L } from './looks.ts'
import type { Look } from './looks.ts'
import { clamp, Dice, mix, mul, noise, smooth } from './math.ts'
import type { V } from './math.ts'
import type { Geo } from './mesh.ts'
import {
  close,
  curve,
  dyed,
  flat,
  lerp,
  look,
  pipe,
  rod,
  SIDES,
  skin,
  slab,
  spin,
  steps,
  sweep,
} from './vehicle-kit.ts'
import type { P, Tone } from './vehicle-kit.ts'

const ALONG = [-1, -0.94, -0.8, -0.5, 0, 0.5, 0.8, 0.94, 1]

export function sack(g: Geo, seed: number, l: number, w: number, h: number, load: number): void {
  const d = new Dice(Math.floor(seed * 9973) + 11)
  const hue = d.range(-1, 1)
  const tint: V = [
    L.sack.tint[0] * (1 + hue * 0.08),
    L.sack.tint[1] * (1 - hue * 0.02),
    L.sack.tint[2] * (1 - hue * 0.1 + 0.06),
  ]
  const cloth: Look = { ...L.sack, tint }
  const len = l * d.range(1.0, 1.08)
  const wid = w * d.range(0.98, 1.1)
  const fat = h * d.range(1.02, 1.14)
  const shift = d.range(-0.25, 0.25)
  const droop = d.range(0.0, 0.02)
  const ear = d.range(0.6, 1.2)
  const around = 10
  const rows = ALONG.map((t) => {
    const e = Math.abs(t)
    const body = Math.pow(Math.max(0, 1 - Math.pow(e, 4.5)), 0.42)
    const swell = 1 + 0.1 * Math.cos((t - shift) * 2.4)
    const half = (wid / 2) * (0.7 + 0.3 * body) * (e > 0.97 ? 0.85 + 0.1 * ear : 1)
    const thick = (fat / 2) * body * swell + (e > 0.97 ? 0 : 0.006)
    return steps(around).map((k): V => {
      const a = k * Math.PI * 2
      const c = Math.cos(a)
      const s = Math.sin(a)
      const z = Math.sign(c) * Math.pow(Math.abs(c), 0.75) * half
      let y = Math.sign(s) * Math.pow(Math.abs(s), 0.8) * thick
      if (s > 0) y *= 1 - 0.12 * load
      else y *= 0.85
      const crease = (noise(t * 3 + seed, k * 4 + seed) - 0.5) * 0.035 * (0.4 + e)
      const x = t * (len / 2) * (1 - 0.04 * (1 - Math.abs(c)) * e * ear - 0.06 * Math.abs(c) * e * e)
      const sagY = -droop * e * e + 0.012 * Math.sin(t * 3 + seed)
      return [x, fat * 0.46 + y + sagY + crease * body * 0.6, z * (1 + crease)]
    })
  })
  const tone: Tone = (p, n) => {
    const ao = lerp(0.5, 1.05, smooth(-0.6, 0.7, n[1]))
    const ends = 1 - 0.25 * smooth(0.6, 1, Math.abs(p[0]) / (len / 2))
    const stain = 0.9 + 0.2 * noise(p[0] * 4 + seed, p[2] * 4 + p[1] * 3)
    return mul([1, 1, 1], ao * ends * stain)
  }
  skin(g, cloth, rows, { loop: true, out: (p) => [p[0] * 0.5, p[1] - fat * 0.46, p[2]], tone, grain: 0.8 })
}

export function crate(g: Geo, w: number, h: number, d: number, seed: number): boolean {
  const dice = new Dice(seed)
  const military = dice.chance(0.5)
  const base: Look = military ? look('paint', [0.3, 0.33, 0.2], 'wood') : dyed(L.wood, [1.35, 1.3, 1.25])
  const batten = dyed(base, 0.82)
  const iron = look('paint', [0.08, 0.08, 0.08])
  const e = 0.09
  const t = 0.025
  g.box(
    dyed(base, 0.3),
    [-w / 2 + t + 0.01, 0.06, -d / 2 + t + 0.01],
    [w / 2 - t - 0.01, h - 0.045, d / 2 - t - 0.01],
    ['ny'],
  )
  for (const s of [-0.35, 0, 0.35]) g.block(dyed(L.wood, 0.8), [s * w, 0.035, 0], [0.1, 0.07, d - 0.04])
  const n = Math.max(4, Math.round((h - 0.07) / 0.16))
  const ph = (h - 0.07) / n
  const sides: [number, number][] = [
    [0, d / 2],
    [Math.PI / 2, w / 2],
    [Math.PI, d / 2],
    [-Math.PI / 2, w / 2],
  ]
  sides.forEach(([yaw, off], f) => {
    const span = f % 2 ? d : w
    g.at([0, 0, 0], yaw, () => {
      const z = off - t
      for (let i = 0; i < n; i++) {
        const y0 = 0.07 + i * ph + 0.004
        const y1 = y0 + ph - 0.008
        const l = dyed(base, dice.range(0.85, 1.12))
        const x0 = -span / 2 + t
        const x1 = span / 2 - t
        const tone: Tone = (p) => mul([1, 1, 1], lerp(0.7, 1, smooth(0, 0.5, p[1])))
        skin(
          g,
          l,
          [
            [y0, z - 0.01],
            [y0 + 0.012, z],
            [y1 - 0.012, z],
            [y1, z - 0.01],
          ].map(([y, zz]): V[] => [
            [x0, y, zz],
            [x1, y, zz],
          ]),
          { out: [0, 0, 1], hard: true, tone },
        )
      }
      const bar = (x0: number, y0: number, x1: number, y1: number): void =>
        g.box(batten, [x0, y0, z - 0.005], [x1, y1, off], ['nz'])
      const hw = span / 2
      bar(-hw, 0.07, -hw + e, h)
      bar(hw - e, 0.07, hw, h)
      bar(-hw + e, 0.07, hw - e, 0.07 + e)
      bar(-hw + e, h - e, hw - e, h)
      if (military) {
        bar(-hw + e, h / 2 - 0.03, hw - e, h / 2 + 0.03)
        for (const s of SIDES) {
          g.block(iron, [s * hw * 0.55, h - e - 0.03, off + 0.008], [0.06, 0.12, 0.016])
          g.block(iron, [s * (hw - 0.05), 0.12, off + 0.004], [0.11, 0.11, 0.01])
          g.block(iron, [s * (hw - 0.05), h - 0.05, off + 0.004], [0.11, 0.11, 0.01])
        }
      } else {
        const dir = f % 2 ? -1 : 1
        const a: V = [-dir * (hw - e), 0.07 + e, z + 0.01]
        const b: V = [dir * (hw - e), h - e, z + 0.01]
        g.beam(batten, a, b, 0.02, 0.09)
      }
      if (f % 2)
        pipe(
          g,
          dyed(L.sack, 1.2),
          curve(
            [
              [-0.14, h * 0.68, off],
              [-0.1, h * 0.6, off + 0.05],
              [0, h * 0.57, off + 0.06],
              [0.1, h * 0.6, off + 0.05],
              [0.14, h * 0.68, off],
            ],
            2,
          ),
          0.014,
          5,
        )
    })
  })
  const m = Math.max(4, Math.round(d / 0.17))
  for (let i = 0; i < m; i++) {
    const z0 = -d / 2 + (i * d) / m
    g.box(
      dyed(base, dice.range(0.9, 1.15)),
      [-w / 2, h - 0.04, z0 + 0.003],
      [w / 2, h - 0.02, z0 + d / m - 0.003],
      ['ny'],
    )
  }
  for (const s of SIDES) g.block(batten, [s * w * 0.3, h - 0.012, 0], [0.1, 0.024, d - 0.02])
  return military
}

const INSULATOR: P[] = [
  [0.03, 0],
  [0.065, 0.02],
  [0.035, 0.065],
  [0.055, 0.09],
  [0.035, 0.15],
  [0, 0.18],
]

export function mast(g: Geo, h: number, lamp: boolean, can: boolean, seed: number): void {
  const d = new Dice(seed)
  const ph = d.range(0, 9)
  const timber = dyed(L.bark, [1.25, 1.2, 1.15])
  const rad = (y: number): number => lerp(0.155, 0.1, y / h)
  const shaft = steps(6, 0, h).map((y) =>
    steps(10).map((k): V => {
      const a = -k * Math.PI * 2
      const r = rad(y) * (1 + 0.05 * Math.sin(a * 3 + ph + y))
      return [Math.cos(a) * r, y, Math.sin(a) * r]
    }),
  )
  skin(g, timber, shaft, { loop: true, tone: (p) => mul([1, 0.97, 0.94], lerp(0.45, 1, smooth(0.6, 1.8, p[1]))) })
  spin(
    g,
    L.woodDark,
    [0, h, 0],
    [0, 1, 0],
    [
      [0.1, 0],
      [0.07, 0.05],
      [0, 0.07],
    ],
    12,
  )
  const arm = dyed(L.wood, 0.85)
  const beam = (half: number, y: number): void => {
    const prof: P[] = [
      [-0.05, -0.06],
      [0.04, -0.06],
      [0.055, -0.045],
      [0.055, 0.045],
      [0.04, 0.06],
      [-0.05, 0.06],
    ]
    sweep(
      g,
      arm,
      [
        [-half, y, 0],
        [half, y, 0],
      ],
      prof,
      [0, 1, 0],
      { hard: true },
    )
    for (const s of SIDES) {
      g.beam(L.dark, [0, y - 0.5, 0.13], [s * half * 0.55, y - 0.02, 0.065], 0.012, 0.045)
      rod(g, L.steel, [s * half * 0.55, y - 0.02, 0.05], [s * half * 0.55, y - 0.02, 0.08], 0.02, 6)
    }
    rod(g, L.steel, [0, y - 0.5, 0.1], [0, y - 0.5, 0.15], 0.022, 6)
  }
  beam(1.0, h - 0.54)
  beam(0.7, h - 1.25)
  const glaze = look('paint', [0.55, 0.85, 0.75], 'glass')
  const pin = (x: number, y: number, k: number): void => {
    rod(g, L.dark, [x, y - 0.02, 0], [x, y + 0.06, 0], 0.012, 5, 0.012, false)
    g.with({ grime: 0 }, () =>
      spin(
        g,
        glaze,
        [x, y + 0.03, 0],
        [0, 1, 0],
        INSULATOR.map(([r, v]): P => [r * k, v * k]),
        8,
        { grain: 0 },
      ),
    )
  }
  for (const o of [-0.85, -0.35, 0.35, 0.85]) pin(o, h - 0.5, 1)
  for (const o of [-0.6, 0.6]) pin(o, h - 1.21, 0.8)
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1
    const y = 2.4 + i * 0.42
    pipe(
      g,
      L.dark,
      [
        [s * 0.1, y, 0],
        [s * 0.3, y, 0],
        [s * 0.32, y + 0.05, 0],
      ],
      0.012,
      4,
    )
  }
  pipe(
    g,
    L.black,
    [
      [0.02, 0, -0.16],
      [0.03, h * 0.5, -0.135],
      [0.02, h - 0.6, -0.11],
    ],
    0.01,
    4,
  )
  g.box(L.yellow, [-0.07, 1.9, 0.13], [0.07, 2.1, 0.16])
  flat(
    g,
    L.black,
    [
      [-0.04, 1.95, 0.163],
      [0.04, 1.95, 0.163],
      [0, 2.05, 0.163],
    ],
    [0, 0, 1],
  )
  if (lamp) {
    pipe(
      g,
      L.steel,
      curve(
        [
          [0.05, 5.1, 0],
          [0.3, 5.5, 0],
          [0.8, 5.78, 0],
          [1.5, 5.84, 0],
        ],
        4,
      ),
      (t) => 0.04 - t * 0.012,
      8,
    )
    rod(g, L.steel, [0.08, 5.75, 0], [0.75, 5.76, 0], 0.015, 5)
    for (const y of [5.12, 5.75])
      rod(g, L.dark, [0, y - 0.03, 0], [0, y + 0.03, 0], rad(y) + 0.015, 12, rad(y) + 0.015, false)
    const shell = steps(8).map((t) => {
      const x = lerp(1.38, 2.05, t)
      const k = Math.pow(Math.sin(clamp(t, 0.04, 0.97) * Math.PI), 0.45)
      const wd = 0.16 * Math.max(0.3, k) * lerp(0.7, 1.1, t)
      const ht = 0.13 * Math.max(0.25, k)
      return close(
        steps(10).map((u): V => {
          const a = u * Math.PI
          return [x, 5.74 + Math.sin(a) * ht, Math.cos(a) * wd]
        }),
      )
    })
    skin(g, L.grey, shell, { loop: true, out: (p) => [0, p[1] - 5.76, p[2]] })
    spin(
      g,
      L.bulb,
      [1.72, 5.745, 0],
      [0, -1, 0],
      [
        [0.12, 0],
        [0.1, 0.04],
        [0, 0.06],
      ],
      10,
    )
  }
  if (can) {
    const c: V = [0.42, 4.6, 0]
    spin(
      g,
      L.grey,
      c,
      [0, 1, 0],
      [
        [0, 0],
        [0.22, 0],
        [0.24, 0.03],
        [0.24, 0.72],
        [0.26, 0.74],
        [0.25, 0.78],
        [0.15, 0.84],
        [0, 0.86],
      ],
      14,
      { tone: (p) => mix([1.0, 0.75, 0.6], [1, 1, 1], smooth(4.6, 5.2, p[1])) },
    )
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      if (Math.cos(a) < -0.5) continue
      g.at([c[0] + Math.cos(a) * 0.26, 4.95, Math.sin(a) * 0.26], -a, () =>
        g.block(dyed(L.grey, 0.85), [0, 0, 0], [0.06, 0.5, 0.015]),
      )
    }
    for (const y of [4.75, 5.2]) slab(g, L.dark, [0.05, y, -0.04], [0.25, y + 0.06, 0.04])
    for (const o of [-0.1, 0.1]) {
      spin(
        g,
        glaze,
        [0.42, 5.43, o],
        [0, 1, 0],
        INSULATOR.map(([r, v]): P => [r * 0.8, v * 1.1]),
        8,
        { grain: 0 },
      )
      pipe(
        g,
        L.black,
        curve(
          [
            [0.42, 5.62, o],
            [0.5, 5.9, o * 2],
            [o > 0 ? 0.6 : 0.35, o > 0 ? h - 1.1 : h - 0.36, 0.02],
          ],
          4,
        ),
        0.01,
        4,
      )
    }
  }
}
