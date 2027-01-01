import { clamp, mix, mul, noise, smooth } from './math.ts'
import type { V } from './math.ts'
import {
  AXLES,
  BED,
  CAB,
  close,
  curve,
  outline,
  cushion,
  disc,
  dyed,
  lerp,
  look,
  pipe,
  rod,
  SIDES,
  skin,
  spin,
  steps,
  sweep,
  TRACK,
  turned,
  TYRE,
} from './vehicle-kit.ts'
import type { P, Rig, Tone } from './vehicle-kit.ts'

const X: V = [1, 0, 0]
const O: V = [0, 0, 0]

export function wheel(r: Rig, c: V, yaw: number, squash = 0.025, detail = 1): void {
  const { g } = r
  const R = TYRE
  const W = 0.19
  const rimR = 0.29
  const segs = detail > 0.5 ? 22 : 16
  const phase = r.dice.range(0, 6.28)
  const press = (p: V): V => {
    const floor = -R + squash
    if (p[1] > floor + 0.12) return p
    const k = clamp((floor + 0.12 - p[1]) / 0.14)
    return [p[0] * (1 + 0.1 * k), Math.max(floor, p[1] + squash * k * 0.6), p[2]]
  }
  const around = (prof: P[], n: number, l = r.rubber, tone?: Tone): void =>
    skin(
      g,
      l,
      prof.map(([rad, h]) =>
        steps(n).map((t) => {
          const a = t * Math.PI * 2 + phase
          return press([h, Math.cos(a) * rad, Math.sin(a) * rad])
        }),
      ),
      { loop: true, tone, grain: 2 },
    )
  const mud: Tone = (p) => {
    const m = noise(p[1] * 5 + phase, p[2] * 5 + p[0] * 3)
    const k = clamp(0.25 + m * 0.6 + (squash > 0 ? smooth(-0.1, -0.5, p[1]) * 0.6 : 0))
    return mix([1, 1, 1], [2.0, 1.65, 1.35], k * 0.5)
  }
  g.at(c, yaw, () => {
    const core = R - 0.03
    around(
      [
        [rimR, -W * 0.78],
        [0.42, -W],
        [core, -W * 0.72],
        [core, W * 0.72],
        [core - 0.08, W],
        [0.4, W * 1.03],
        [rimR, W * 0.8],
      ],
      segs,
      r.rubber,
      mud,
    )
    const lugs = detail > 0.5 ? 16 : 12
    const lug = dyed(r.rubber, 1.25)
    for (let i = 0; i < lugs; i++)
      for (const s of SIDES) {
        const a0 = phase + ((i + (s > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2
        const pt = (h: number, da: number, rad: number): V => {
          const a = a0 + da + h * 0.55
          return press([s * h, Math.cos(a) * rad, Math.sin(a) * rad])
        }
        const half = (Math.PI / lugs) * 0.52
        const st: [number, number, number][] = [
          [0.004, core - 0.005, R - 0.004],
          [W * 0.72, core - 0.005, R],
          [W * 0.98, core - 0.075, core - 0.035],
        ]
        const top = st.map(([h, , o]) => [pt(h, -half, o), pt(h, half, o)])
        const out = (p: V): V => [p[0] * 2, p[1], p[2]]
        skin(g, lug, top, { out, tone: mud, grain: 2 })
        for (const e of [-1, 1]) {
          const a = a0 + e * half + 0.06
          const side: V = [0, -Math.sin(a) * e, Math.cos(a) * e]
          skin(
            g,
            lug,
            st.map(([h, b, o]) => [pt(h, e * half * 1.15, b), pt(h, e * half, o)]),
            { out: side, tone: mud, grain: 2 },
          )
        }
      }
    const rim = dyed(r.paint, 0.62)
    const grime: Tone = (p) => {
      const d = Math.hypot(p[1], p[2])
      const k = 0.55 + 0.45 * smooth(-0.02, 0.16, p[0]) + 0.1 * noise(d * 20 + phase, p[1] * 9)
      return mul([1.1, 1.0, 0.92], k)
    }
    const n = detail > 0.5 ? 16 : 12
    turned(
      g,
      rim,
      O,
      X,
      [
        [
          [rimR + 0.005, 0.14],
          [rimR + 0.015, 0.17],
          [rimR - 0.015, 0.165],
        ],
        [
          [rimR - 0.015, 0.165],
          [rimR - 0.05, 0.03],
          [0.17, 0.06],
          [0.12, 0.07],
        ],
        [
          [0.125, 0.065],
          [0.115, 0.12],
          [0.085, 0.13],
        ],
        [
          [0.085, 0.13],
          [0.065, 0.2],
          [0, 0.22],
        ],
      ],
      n,
      { tone: grime },
    )
    disc(g, r.iron, [-0.15, 0, 0], [-1, 0, 0], rimR, 12)
    if (detail < 0.5) return
    for (let i = 0; i < 6; i++) {
      const a = phase + (i / 6) * Math.PI * 2
      const y = Math.cos(a)
      const z = Math.sin(a)
      rod(g, r.iron, [0.06, y * 0.152, z * 0.152], [0.095, y * 0.152, z * 0.152], 0.018, 5, 0.014)
      const b = a + Math.PI / 6
      disc(
        g,
        r.iron,
        [0.052, Math.cos(b) * 0.212, Math.sin(b) * 0.212],
        [1, Math.cos(b) * 0.3, Math.sin(b) * 0.3],
        0.026,
        6,
      )
    }
    pipe(
      g,
      r.iron,
      [
        [0.21, 0, 0],
        [0.235, 0.02, 0],
        [0.22, 0.14, 0.03],
        [0.19, 0.27, 0.04],
      ],
      0.012,
      4,
    )
  })
}

function axle(r: Rig, z: number, front: boolean): void {
  const { g, iron } = r
  const y = TYRE - 0.02
  rod(g, iron, [-TRACK + 0.1, y, z], [TRACK - 0.1, y, z], 0.065, 10, 0.065, false)
  const dx = front ? 0.22 : 0.12
  spin(
    g,
    iron,
    [dx, y, z],
    [0, 0, 1],
    [
      [0, -0.24],
      [0.09, -0.14],
      [0.17, -0.08],
      [0.2, 0],
      [0.18, 0.09],
      [0, 0.19],
    ],
    10,
  )
  for (const s of SIDES) {
    spin(
      g,
      iron,
      [s * (TRACK - 0.36), y, z],
      [s, 0, 0],
      [
        [0.07, 0],
        [0.12, 0.06],
        [0.2, 0.12],
        [0.21, 0.24],
      ],
      10,
    )
    if (front) spring(r, s * 0.46, z, 0.62, y + 0.1, 0.12)
  }
  if (front) rod(g, iron, [-0.68, y - 0.03, z + 0.2], [0.68, y - 0.03, z + 0.2], 0.025, 6)
}

function spring(r: Rig, x: number, z: number, half: number, y: number, rise: number): void {
  for (let k = 0; k < 2; k++) {
    const h = half * (1 - k * 0.35)
    const path = steps(4, -1, 1).map((t): V => [x, y - k * 0.04 + rise * ((t * h) / half) ** 2, z + t * h])
    sweep(
      r.g,
      r.iron,
      path,
      [
        [-0.045, -0.018],
        [0.045, -0.018],
        [0.045, 0.018],
        [-0.045, 0.018],
      ],
      [0, 1, 0],
      { hard: true },
    )
  }
}

export function chassis(r: Rig): void {
  const { g, iron } = r
  const [a0, a1, a2] = AXLES
  for (const z of AXLES)
    for (const s of SIDES) wheel(r, [s * TRACK, TYRE - 0.025, z], (s > 0 ? 0 : Math.PI) + (z === a0 ? 0.12 : 0))
  AXLES.forEach((z, i) => axle(r, z, i === 0))
  for (const s of SIDES) {
    const x = s * 0.46
    g.box(iron, [x - 0.04, 0.84, -3.55], [x + 0.04, 1.06, 3.45])
    g.box(iron, [x - 0.06, 1.04, -3.55], [x + 0.06, 1.07, 3.45])
    const mid = (a1 + a2) / 2
    spring(r, s * 0.56, mid, 0.66, 0.8, -0.13)
    rod(g, iron, [s * 0.4, 0.7, mid], [s * 0.62, 0.7, mid], 0.09, 10)
    g.box(iron, [x - 0.05, 0.7, mid - 0.12], [x + 0.05, 0.86, mid + 0.12])
    rod(g, iron, [s * 0.5, 0.86, a0 + 0.25], [s * 0.55, 0.6, a0 + 0.12], 0.03, 6)
    for (const e of [-1, 1]) g.box(iron, [x - 0.05, 0.74, a0 + e * 0.62 - 0.05], [x + 0.05, 0.86, a0 + e * 0.62 + 0.05])
  }
  for (const z of [-3.4, -2.0, -1.0, 0.2, 1.84, 3.4]) g.box(iron, [-0.46, 0.88, z - 0.05], [0.46, 1.02, z + 0.05])
  cushion(g, iron, [0, 1.05, -2.9], [0.62, 0.6, 0.9], 0.08, 0)
  cushion(g, iron, [0, 0.72, -2.95], [0.36, 0.2, 0.6], 0.05, 0)
  rod(g, iron, [0, 0.92, -2.45], [0, 0.86, -1.5], 0.2, 10, 0.12)
  cushion(g, iron, [0.08, 0.78, -0.9], [0.4, 0.4, 0.4], 0.06, 0)
  rod(g, iron, [0.1, 0.72, -1.1], [0.22, 0.56, a0 + 0.2], 0.04, 8)
  rod(g, iron, [0.1, 0.72, -0.7], [0.12, 0.56, a1 - 0.2], 0.045, 8)
  rod(g, iron, [0.12, 0.58, a1 + 0.15], [0.12, 0.56, a2 - 0.2], 0.04, 8)
  rod(g, iron, [0.12, 0.56, a1 + 0.1], [0.12, 0.58, a1 + 0.24], 0.07, 8)

  const tank = dyed(r.paint, 0.8)
  const tz = 0.02
  cushion(g, tank, [-0.86, 0.86, tz], [0.56, 0.5, 0.95], 0.12, 2, { tone: r.wear })
  for (const o of [-0.28, 0.28])
    skin(
      g,
      iron,
      [-0.025, 0.025].map((d) =>
        close(outline(0.58, 0.52, 0.13, 3)).map(([x, y]): V => [-0.86 + x, 0.86 + y, tz + o + d]),
      ),
      { loop: true },
    )
  rod(g, iron, [-1.0, 1.08, tz - 0.1], [-1.08, 1.16, tz - 0.1], 0.05, 10)
  rod(g, r.bright, [-1.08, 1.16, tz - 0.1], [-1.1, 1.18, tz - 0.1], 0.06, 10)
  for (const o of [-0.28, 0.28]) g.box(iron, [-0.7, 0.95, tz + o - 0.03], [-0.46, 1.02, tz + o + 0.03])

  cushion(g, dyed(r.paint, 0.7), [0.84, 0.95, 0.05], [0.5, 0.34, 0.8], 0.03, 0)
  cushion(g, dyed(r.paint, 0.6), [0.85, 1.12, 0.05], [0.53, 0.05, 0.83], 0.02, 0)
  for (const o of [-0.22, 0.22]) g.box(iron, [1.085, 0.98, 0.05 + o - 0.03], [1.11, 1.1, 0.05 + o + 0.03])
  g.box(iron, [0.46, 0.9, -0.2], [0.6, 1.0, 0.3])
  rod(g, iron, [0.2, 0.7, -0.4], [0.2, 0.7, 0.3], 0.11, 10)

  const hot = r.rust
  pipe(
    g,
    hot,
    curve(
      [
        [0.3, 1.1, -2.7],
        [0.36, 0.8, -2.4],
        [0.36, 0.72, -1.6],
        [0.6, 0.66, -1.0],
        [0.72, 0.64, -0.6],
      ],
      3,
    ),
    0.04,
    8,
  )
  spin(
    g,
    hot,
    [0.72, 0.64, -0.62],
    [0, 0, 1],
    [
      [0.04, 0],
      [0.1, 0.05],
      [0.11, 0.1],
      [0.11, 0.75],
      [0.1, 0.8],
      [0.04, 0.85],
    ],
    12,
  )
  const tail = curve(
    [
      [0.72, 0.64, 0.2],
      [0.74, 0.64, 0.4],
      [0.95, 0.62, 0.52],
      [1.2, 0.56, 0.56],
    ],
    3,
  )
  pipe(g, hot, tail, 0.042, 8)
  disc(g, look('paint', [0.01, 0.01, 0.01]), [1.19, 0.562, 0.558], [1, -0.25, 0.15], 0.04, 8)

  for (const s of SIDES) {
    const z = a2 + 0.68
    skin(
      g,
      r.rubber,
      steps(4).map((v) =>
        steps(3, -1, 1).map((u): V => [
          s * TRACK + u * 0.22,
          lerp(BED.floor - 0.1, 0.32, v),
          z + v * v * 0.06 + Math.abs(u) * 0.01,
        ]),
      ),
      { both: true, grain: 2 },
    )
    g.box(iron, [s * TRACK - 0.23, BED.floor - 0.14, z - 0.02], [s * TRACK + 0.23, BED.floor - 0.08, z + 0.02])
  }

  const sz = (CAB.back + BED.front) / 2
  wheel(r, [0.62, 1.72, sz], -Math.PI / 2 + 0.0, 0, 0.4)
  g.box(iron, [0.3, 1.05, sz - 0.2], [0.95, 1.14, sz + 0.2])
  for (const x of [0.35, 0.9]) g.beam(iron, [x, 1.1, sz - 0.21], [x, 2.1, sz - 0.21], 0.05)
  g.beam(iron, [0.3, 1.1, sz], [0.46, 0.95, sz], 0.08)
  cushion(g, dyed(r.paint, 0.75), [-0.72, 1.35, sz], [0.7, 0.5, 0.4], 0.03, 0)
  g.box(iron, [-0.75, 1.4, sz - 0.1], [-0.7, 1.5, sz + 0.1])
  g.box(iron, [-1.09, 1.45, sz - 0.04], [-1.06, 1.55, sz + 0.04])
  g.box(iron, [-0.8, 1.0, sz - 0.15], [-0.46, 1.12, sz + 0.15])
}
